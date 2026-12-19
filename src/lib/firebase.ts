import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import appletFirebaseConfig from '../../firebase-applet-config.json';
import type {
  CefrLevel,
  ConversationSession,
  Lesson,
  UserProfile,
  VocabCard,
} from '../types';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getIsoWeekKey,
  getUserTimezone,
} from './gamification';
import { normalizeTutorVoice } from './tutorVoice';

// Projeto Firebase ativo: as variáveis VITE_FIREBASE_* do .env têm
// prioridade (é assim que se troca de conta/projeto — ver .env.example).
// O firebase-applet-config.json do AI Studio fica só como fallback legado
// enquanto o novo projeto não é configurado no .env.
const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || appletFirebaseConfig.apiKey,
  authDomain:
    env.VITE_FIREBASE_AUTH_DOMAIN || appletFirebaseConfig.authDomain,
  projectId:
    env.VITE_FIREBASE_PROJECT_ID || appletFirebaseConfig.projectId,
  appId: env.VITE_FIREBASE_APP_ID || appletFirebaseConfig.appId,
  storageBucket:
    env.VITE_FIREBASE_STORAGE_BUCKET || appletFirebaseConfig.storageBucket,
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    appletFirebaseConfig.messagingSenderId,
  measurementId:
    env.VITE_FIREBASE_MEASUREMENT_ID || appletFirebaseConfig.measurementId,
};
const firestoreDatabaseId =
  env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
  appletFirebaseConfig.firestoreDatabaseId;

const app = initializeApp(firebaseConfig);
export const db =
  firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function createDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

export function getAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.startsWith('auth/')) return code;
  }
  const msg = err instanceof Error ? err.message : '';
  const match = msg.match(/auth\/[a-z-]+/);
  return match ? match[0] : '';
}

export function getGoogleSignInErrorMessage(err: unknown): string {
  const code = getAuthErrorCode(err);
  const hostname =
    typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login cancelado. Clique novamente quando estiver pronto.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou o pop-up de login. Permita pop-ups para este site e tente novamente.';
    case 'auth/unauthorized-domain':
      return (
        `O domínio "${hostname}" não está autorizado no Firebase para este projeto. ` +
        `Adicione "${hostname}" em Firebase Console → Authentication → Settings → Authorized domains ` +
        `(projeto ${FIREBASE_PROJECT_ID}: https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings) ` +
        `e acesse o app por esse domínio.`
      );
    case 'auth/operation-not-allowed':
      return 'O login com Google está desativado neste projeto Firebase. Habilite-o em Firebase Console → Authentication → Sign-in method → Google.';
    case 'auth/internal-error':
      return 'Não foi possível concluir o login com o Google (auth/internal-error). Em desenvolvimento local, verifique se o domínio atual está autorizado no Firebase (Authentication → Settings → Authorized domains).';
    default:
      return code
        ? `Não foi possível entrar com o Google (${code}). Verifique a configuração do Firebase Authentication e tente novamente.`
        : 'Não foi possível entrar com o Google. Verifique se pop-ups estão permitidos.';
  }
}

// O SDK valida a origem no fluxo redirect, mas no popup a validação acontece
// no handler (authDomain) e volta como erro genérico. Consultar a lista
// pública de domínios autorizados antes de abrir o popup torna o erro
// auth/unauthorized-domain determinístico e acionável.
let authorizedDomainsCache: string[] | null = null;

async function fetchAuthorizedDomains(): Promise<string[] | null> {
  if (authorizedDomainsCache) return authorizedDomainsCache;
  try {
    const params = new URLSearchParams({
      key: firebaseConfig.apiKey,
      projectId: firebaseConfig.projectId,
    });
    const res = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?${params}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { authorizedDomains?: unknown };
    if (!Array.isArray(data.authorizedDomains)) return null;
    authorizedDomainsCache = data.authorizedDomains.filter(
      (d): d is string => typeof d === 'string'
    );
    return authorizedDomainsCache;
  } catch {
    return null;
  }
}

async function assertCurrentDomainAuthorized() {
  if (typeof window === 'undefined') return;
  const hostname = window.location.hostname.toLowerCase();
  if (!hostname) return;
  const domains = await fetchAuthorizedDomains();
  // Fail-open: se não deu para consultar a configuração, deixa o SDK tentar
  // e reportar o erro real do fluxo popup/redirect.
  if (!domains) return;
  const authorized = domains.some((domain) => {
    const expected = domain.toLowerCase();
    return (
      expected === hostname ||
      (expected.startsWith('*.') && hostname.endsWith(expected.slice(1)))
    );
  });
  if (!authorized) {
    const err = new Error(
      `Firebase: Error (auth/unauthorized-domain). Domain "${hostname}" is not authorized for OAuth operations for project "${FIREBASE_PROJECT_ID}".`
    ) as Error & { code: string };
    err.code = 'auth/unauthorized-domain';
    throw err;
  }
}

export async function signInWithGoogle() {
  await assertCurrentDomainAuthorized();
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = getAuthErrorCode(err);
    // Popup bloqueado (Brave Shields, Safari, iframe): o redirect não
    // depende de popup. Em domínio não autorizado, signInWithRedirect
    // lança auth/unauthorized-domain antes de navegar.
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return signInWithRedirect(auth, googleProvider);
    }
    throw err;
  }
}

export async function completeRedirectSignIn() {
  try {
    return await getRedirectResult(auth);
  } catch (err) {
    console.error('Erro ao concluir login com Google via redirect:', err);
    throw err;
  }
}

export async function signOutUser() {
  return firebaseSignOut(auth);
}

// Defensive sanitizers matching firebase-blueprint.json & firestore.rules limits
function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as UserProfile;
    // Legacy profiles (pre-Fluumi) stored stage/overtake counters under old keys.
    const legacy = data as unknown as Record<string, unknown>;
    const fluumiLevel =
      data.fluumiLevel ??
      (legacy['doupiLevel'] as number | undefined) ??
      (legacy['cuiudoLevel'] as number | undefined);
    const fluumiTitle =
      data.fluumiTitle ??
      (legacy['doupiTitle'] as string | undefined) ??
      (legacy['cuiudoTitle'] as string | undefined);
    const overtakeCount = data.overtakeCount ?? (legacy['mogCount'] as number | undefined);
    const theme =
      data.theme === 'light' || data.theme === 'dark' || data.theme === 'system'
        ? data.theme
        : 'light';
    return {
      ...data,
      fluumiLevel,
      fluumiTitle,
      overtakeCount,
      theme,
      preferredVoice: normalizeTutorVoice(data.preferredVoice),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(profile: Omit<UserProfile, 'createdAt' | 'updatedAt'>) {
  const path = `users/${profile.uid}`;
  try {
    const tz = profile.timezone || getUserTimezone();
    const weekKey = profile.weekKey || getIsoWeekKey(new Date(), tz);
    const defaultNickname = (profile.nickname || profile.displayName || 'Você').trim().slice(0, 60);
    const payload = stripUndefined({
      uid: profile.uid,
      displayName: profile.displayName.slice(0, 120) || 'Você',
      nickname: defaultNickname,
      avatarId: (profile.avatarId || 'fluumi_pink').slice(0, 40),
      email: profile.email.slice(0, 200),
      photoURL: profile.photoURL ? profile.photoURL.slice(0, 500) : undefined,
      level: profile.level,
      estimatedLevel: profile.estimatedLevel,
      interests: profile.interests.slice(0, 15).map((s) => s.slice(0, 60)),
      objectives: profile.objectives.slice(0, 10).map((s) => s.slice(0, 120)),
      customObjective: profile.customObjective
        ? profile.customObjective.slice(0, 300)
        : undefined,
      onboardingCompleted: profile.onboardingCompleted,
      preferredVoice: normalizeTutorVoice(profile.preferredVoice),
      tutorSpeed:
        typeof profile.tutorSpeed === 'number'
          ? Math.min(2, Math.max(0.5, profile.tutorSpeed))
          : undefined,
      theme: profile.theme,
      totalReadingsCompleted: Math.max(0, Math.floor(profile.totalReadingsCompleted)),
      totalConversations: Math.max(0, Math.floor(profile.totalConversations)),
      totalCardsReviewed: Math.max(0, Math.floor(profile.totalCardsReviewed)),
      totalXp: Math.max(0, Math.floor(profile.totalXp ?? 0)),
      weeklyXp: Math.max(0, Math.floor(profile.weeklyXp ?? 0)),
      weekKey,
      fluumiLevel: Math.min(7, Math.max(1, Math.floor(profile.fluumiLevel ?? 1))),
      fluumiTitle: (profile.fluumiTitle || 'Semente').slice(0, 60),
      currentStreak: Math.max(0, Math.floor(profile.currentStreak ?? 0)),
      longestStreak: Math.max(0, Math.floor(profile.longestStreak ?? 0)),
      timezone: tz.slice(0, 80),
      overtakeCount: Math.max(0, Math.floor(profile.overtakeCount ?? 0)),
      podiumCount: Math.max(0, Math.floor(profile.podiumCount ?? 0)),
      unlockedAchievements: (profile.unlockedAchievements ?? []).slice(0, 50),
      soundEnabled: profile.soundEnabled ?? true,
      soundVolume: typeof profile.soundVolume === 'number' ? Math.max(0, Math.min(1, profile.soundVolume)) : 0.6,
      notificationPrefs: profile.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS,
      publicLeaderboardOptIn: profile.publicLeaderboardOptIn ?? true,
      activeGroupIds: (profile.activeGroupIds ?? []).slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', profile.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'nickname'
      | 'avatarId'
      | 'photoURL'
      | 'level'
      | 'estimatedLevel'
      | 'interests'
      | 'objectives'
      | 'customObjective'
      | 'onboardingCompleted'
      | 'preferredVoice'
      | 'tutorSpeed'
      | 'theme'
      | 'soundEnabled'
      | 'soundVolume'
      | 'notificationPrefs'
      | 'publicLeaderboardOptIn'
      | 'timezone'
    >
  >
) {
  const path = `users/${uid}`;
  try {
    const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      sanitized.displayName = updates.displayName.trim().slice(0, 120) || 'Você';
    }
    if (updates.nickname !== undefined) {
      sanitized.nickname = updates.nickname.trim().slice(0, 60) || 'Você';
    }
    if (updates.avatarId !== undefined) {
      sanitized.avatarId = updates.avatarId.slice(0, 40);
    }
    if (updates.photoURL !== undefined) {
      sanitized.photoURL = updates.photoURL.slice(0, 500);
    }
    if (updates.level !== undefined) sanitized.level = updates.level;
    if (updates.estimatedLevel !== undefined) sanitized.estimatedLevel = updates.estimatedLevel;
    if (updates.interests !== undefined) {
      sanitized.interests = updates.interests.slice(0, 15).map((s) => s.slice(0, 60));
    }
    if (updates.objectives !== undefined) {
      sanitized.objectives = updates.objectives.slice(0, 10).map((s) => s.slice(0, 120));
    }
    if (updates.customObjective !== undefined) {
      sanitized.customObjective = updates.customObjective.slice(0, 300);
    }
    if (updates.onboardingCompleted !== undefined) {
      sanitized.onboardingCompleted = updates.onboardingCompleted;
    }
    if (updates.preferredVoice !== undefined) {
      sanitized.preferredVoice = normalizeTutorVoice(updates.preferredVoice);
    }
    if (updates.tutorSpeed !== undefined) {
      sanitized.tutorSpeed = Math.min(2, Math.max(0.5, Number(updates.tutorSpeed)));
    }
    if (updates.theme !== undefined) sanitized.theme = updates.theme;
    if (updates.soundEnabled !== undefined) sanitized.soundEnabled = Boolean(updates.soundEnabled);
    if (updates.soundVolume !== undefined) {
      sanitized.soundVolume = Math.max(0, Math.min(1, Number(updates.soundVolume)));
    }
    if (updates.notificationPrefs !== undefined) {
      sanitized.notificationPrefs = updates.notificationPrefs;
    }
    if (updates.publicLeaderboardOptIn !== undefined) {
      sanitized.publicLeaderboardOptIn = Boolean(updates.publicLeaderboardOptIn);
    }
    if (updates.timezone !== undefined) {
      sanitized.timezone = updates.timezone.slice(0, 80);
    }

    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProgress(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'lastLessonId'
      | 'estimatedLevel'
      | 'totalReadingsCompleted'
      | 'totalConversations'
      | 'totalCardsReviewed'
      | 'totalXp'
      | 'weeklyXp'
      | 'weekKey'
      | 'fluumiLevel'
      | 'fluumiTitle'
      | 'currentStreak'
      | 'longestStreak'
      | 'lastQualifyingDate'
      | 'timezone'
      | 'overtakeCount'
      | 'podiumCount'
      | 'unlockedAchievements'
      | 'activeGroupIds'
    >
  >
) {
  const path = `users/${uid}`;
  try {
    const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.lastLessonId !== undefined) {
      sanitized.lastLessonId = updates.lastLessonId.slice(0, 128);
    }
    if (updates.estimatedLevel !== undefined) {
      sanitized.estimatedLevel = updates.estimatedLevel;
    }
    if (updates.totalReadingsCompleted !== undefined) {
      sanitized.totalReadingsCompleted = Math.max(0, Math.floor(updates.totalReadingsCompleted));
    }
    if (updates.totalConversations !== undefined) {
      sanitized.totalConversations = Math.max(0, Math.floor(updates.totalConversations));
    }
    if (updates.totalCardsReviewed !== undefined) {
      sanitized.totalCardsReviewed = Math.max(0, Math.floor(updates.totalCardsReviewed));
    }
    if (updates.totalXp !== undefined) {
      sanitized.totalXp = Math.max(0, Math.floor(updates.totalXp));
    }
    if (updates.weeklyXp !== undefined) {
      sanitized.weeklyXp = Math.max(0, Math.floor(updates.weeklyXp));
    }
    if (updates.weekKey !== undefined) {
      sanitized.weekKey = updates.weekKey.slice(0, 16);
    }
    if (updates.fluumiLevel !== undefined) {
      sanitized.fluumiLevel = Math.min(7, Math.max(1, Math.floor(updates.fluumiLevel)));
    }
    if (updates.fluumiTitle !== undefined) {
      sanitized.fluumiTitle = updates.fluumiTitle.slice(0, 60);
    }
    if (updates.currentStreak !== undefined) {
      sanitized.currentStreak = Math.max(0, Math.floor(updates.currentStreak));
    }
    if (updates.longestStreak !== undefined) {
      sanitized.longestStreak = Math.max(0, Math.floor(updates.longestStreak));
    }
    if (updates.lastQualifyingDate !== undefined) {
      sanitized.lastQualifyingDate = updates.lastQualifyingDate.slice(0, 16);
    }
    if (updates.timezone !== undefined) {
      sanitized.timezone = updates.timezone.slice(0, 80);
    }
    if (updates.overtakeCount !== undefined) {
      sanitized.overtakeCount = Math.max(0, Math.floor(updates.overtakeCount));
    }
    if (updates.podiumCount !== undefined) {
      sanitized.podiumCount = Math.max(0, Math.floor(updates.podiumCount));
    }
    if (updates.unlockedAchievements !== undefined) {
      sanitized.unlockedAchievements = updates.unlockedAchievements.slice(0, 50);
    }
    if (updates.activeGroupIds !== undefined) {
      sanitized.activeGroupIds = updates.activeGroupIds.slice(0, 20);
    }
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Lessons
export async function listLessons(uid: string): Promise<Lesson[]> {
  const path = `users/${uid}/lessons`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Lesson);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createLesson(
  uid: string,
  data: {
    title: string;
    topic: string;
    level: CefrLevel;
    estimatedMinutes: number;
    paragraphs: string[];
    vocabularyHighlights: string[];
  }
): Promise<Lesson> {
  const id = createDocId('lsn');
  const path = `users/${uid}/lessons/${id}`;
  try {
    const cleanParagraphs = data.paragraphs
      .map((p) => p.trim().slice(0, 2500))
      .filter(Boolean)
      .slice(0, 20);
    const payload = {
      id,
      userId: uid,
      title: data.title.trim().slice(0, 200) || 'English Reading',
      topic: data.topic.trim().slice(0, 120) || 'General',
      level: data.level,
      estimatedMinutes: Math.min(120, Math.max(1, Math.round(data.estimatedMinutes || 3))),
      paragraphs: cleanParagraphs.length > 0 ? cleanParagraphs : ['Reading text unavailable.'],
      vocabularyHighlights: data.vocabularyHighlights
        .map((v) => v.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20),
      readingCompleted: false,
      vocabPracticed: false,
      conversationCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'lessons', id), payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLessonProgress(
  uid: string,
  lessonId: string,
  updates: Partial<Pick<Lesson, 'readingCompleted' | 'vocabPracticed' | 'conversationCompleted'>>
) {
  const path = `users/${uid}/lessons/${lessonId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'lessons', lessonId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLesson(uid: string, lessonId: string) {
  const path = `users/${uid}/lessons/${lessonId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'lessons', lessonId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Unified Vocabulary Deck
export async function listCards(uid: string): Promise<VocabCard[]> {
  const path = `users/${uid}/cards`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VocabCard);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCard(
  uid: string,
  card: Omit<VocabCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<VocabCard> {
  const id = createDocId('crd');
  const path = `users/${uid}/cards/${id}`;
  try {
    const payload = stripUndefined({
      id,
      userId: uid,
      term: card.term.trim().slice(0, 160),
      normalizedTerm: card.normalizedTerm.trim().slice(0, 160),
      translation: card.translation.trim().slice(0, 240),
      contextMeaning: card.contextMeaning ? card.contextMeaning.trim().slice(0, 400) : undefined,
      example: card.example.trim().slice(0, 400),
      pronunciation: card.pronunciation ? card.pronunciation.trim().slice(0, 120) : undefined,
      partOfSpeech: card.partOfSpeech ? card.partOfSpeech.trim().slice(0, 60) : undefined,
      sourceLessonId: card.sourceLessonId ? card.sourceLessonId.slice(0, 128) : undefined,
      sourceLessonTitle: card.sourceLessonTitle ? card.sourceLessonTitle.slice(0, 200) : undefined,
      dueAt: card.dueAt,
      lastReviewAt: card.lastReviewAt,
      fsrsState: card.fsrsState,
      stability: card.stability,
      difficulty: card.difficulty,
      elapsedDays: Math.max(0, Math.round(card.elapsedDays)),
      scheduledDays: Math.max(0, Math.round(card.scheduledDays)),
      learningSteps: Math.max(0, Math.round(card.learningSteps)),
      reps: Math.max(0, Math.round(card.reps)),
      lapses: Math.max(0, Math.round(card.lapses)),
      isHardFlag: Boolean(card.isHardFlag),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'cards', id), payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() } as VocabCard;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCardContent(
  uid: string,
  cardId: string,
  updates: Partial<
    Pick<
      VocabCard,
      | 'term'
      | 'normalizedTerm'
      | 'translation'
      | 'contextMeaning'
      | 'example'
      | 'pronunciation'
      | 'partOfSpeech'
      | 'isHardFlag'
    >
  >
) {
  const path = `users/${uid}/cards/${cardId}`;
  try {
    const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.term !== undefined) sanitized.term = updates.term.trim().slice(0, 160);
    if (updates.normalizedTerm !== undefined) {
      sanitized.normalizedTerm = updates.normalizedTerm.trim().slice(0, 160);
    }
    if (updates.translation !== undefined) {
      sanitized.translation = updates.translation.trim().slice(0, 240);
    }
    if (updates.contextMeaning !== undefined) {
      sanitized.contextMeaning = updates.contextMeaning.trim().slice(0, 400);
    }
    if (updates.example !== undefined) sanitized.example = updates.example.trim().slice(0, 400);
    if (updates.pronunciation !== undefined) {
      sanitized.pronunciation = updates.pronunciation.trim().slice(0, 120);
    }
    if (updates.partOfSpeech !== undefined) {
      sanitized.partOfSpeech = updates.partOfSpeech.trim().slice(0, 60);
    }
    if (updates.isHardFlag !== undefined) sanitized.isHardFlag = updates.isHardFlag;

    await updateDoc(doc(db, 'users', uid, 'cards', cardId), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordCardFsrsReview(
  uid: string,
  cardId: string,
  nextFsrs: {
    dueAt: number;
    lastReviewAt: number;
    fsrsState: number;
    stability: number;
    difficulty: number;
    elapsedDays: number;
    scheduledDays: number;
    learningSteps: number;
    reps: number;
    lapses: number;
    isHardFlag: boolean;
  },
  reviewLog: {
    rating: number;
    stateBefore: number;
    stateAfter: number;
    scheduledDays: number;
  }
) {
  const cardPath = `users/${uid}/cards/${cardId}`;
  const reviewId = createDocId('rev');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'cards', cardId), {
      dueAt: nextFsrs.dueAt,
      lastReviewAt: nextFsrs.lastReviewAt,
      fsrsState: nextFsrs.fsrsState,
      stability: nextFsrs.stability,
      difficulty: nextFsrs.difficulty,
      elapsedDays: Math.max(0, Math.round(nextFsrs.elapsedDays)),
      scheduledDays: Math.max(0, Math.round(nextFsrs.scheduledDays)),
      learningSteps: Math.max(0, Math.round(nextFsrs.learningSteps)),
      reps: Math.max(0, Math.round(nextFsrs.reps)),
      lapses: Math.max(0, Math.round(nextFsrs.lapses)),
      isHardFlag: nextFsrs.isHardFlag,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'cards', cardId, 'reviews', reviewId), {
      id: reviewId,
      userId: uid,
      cardId,
      rating: reviewLog.rating,
      stateBefore: reviewLog.stateBefore,
      stateAfter: reviewLog.stateAfter,
      scheduledDays: Math.max(0, Math.round(reviewLog.scheduledDays)),
      reviewedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, cardPath);
  }
}

export async function deleteCard(uid: string, cardId: string) {
  const path = `users/${uid}/cards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Conversations
export async function listConversations(uid: string): Promise<ConversationSession[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ConversationSession);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createConversation(
  uid: string,
  data: Omit<ConversationSession, 'id' | 'userId' | 'createdAt'>
): Promise<ConversationSession> {
  const id = createDocId('cnv');
  const path = `users/${uid}/conversations/${id}`;
  try {
    const payload = stripUndefined({
      id,
      userId: uid,
      mode: data.mode,
      lessonId: data.lessonId ? data.lessonId.slice(0, 128) : undefined,
      lessonTitle: data.lessonTitle ? data.lessonTitle.slice(0, 200) : undefined,
      durationSeconds: Math.min(14400, Math.max(0, Math.round(data.durationSeconds))),
      topics: data.topics.slice(0, 10).map((t) => t.slice(0, 120)),
      practicedVocabulary: data.practicedVocabulary.slice(0, 30).map((v) => v.slice(0, 120)),
      corrections: data.corrections.slice(0, 15).map((c) => ({
        original: c.original.slice(0, 240),
        corrected: c.corrected.slice(0, 240),
        explanationPt: c.explanationPt.slice(0, 320),
      })),
      improvements: data.improvements.slice(0, 10).map((s) => s.slice(0, 300)),
      nextSuggestions: data.nextSuggestions.slice(0, 10).map((s) => s.slice(0, 300)),
      summaryText: data.summaryText.slice(0, 2000),
      transcript: data.transcript.slice(0, 120).map((t) => ({
        role: t.role,
        text: t.text.slice(0, 1000),
      })),
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'conversations', id), payload);
    return { ...payload, createdAt: Date.now() } as ConversationSession;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAllUserData(uid: string) {
  const path = `users/${uid}`;
  try {
    const [lessonsSnap, cardsSnap, convsSnap, activitySnap, xpSnap, achSnap, notifSnap] =
      await Promise.all([
        getDocs(collection(db, `users/${uid}/lessons`)),
        getDocs(collection(db, `users/${uid}/cards`)),
        getDocs(collection(db, `users/${uid}/conversations`)),
        getDocs(collection(db, `users/${uid}/dailyActivity`)),
        getDocs(collection(db, `users/${uid}/xpEvents`)),
        getDocs(collection(db, `users/${uid}/achievements`)),
        getDocs(collection(db, `users/${uid}/notifications`)),
      ]);

    const refs = [
      ...lessonsSnap.docs.map((d) => d.ref),
      ...cardsSnap.docs.map((d) => d.ref),
      ...convsSnap.docs.map((d) => d.ref),
      ...activitySnap.docs.map((d) => d.ref),
      ...xpSnap.docs.map((d) => d.ref),
      ...achSnap.docs.map((d) => d.ref),
      ...notifSnap.docs.map((d) => d.ref),
      doc(db, 'leaderboard', uid),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
