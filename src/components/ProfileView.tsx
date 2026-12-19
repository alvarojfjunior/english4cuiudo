import { useState } from 'react';
import {
  Award,
  Bell,
  Check,
  Download,
  Flame,
  Gauge,
  Loader2,
  LogOut,
  Plus,
  Trash2,
  TrendingUp,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { playTutorSample } from '../lib/api';
import {
  clampTutorSpeed,
  effectiveLevelKey,
  LEVEL_TUTOR_PRESETS,
  resolveTutorSpeed,
  TUTOR_SPEED_MAX,
  TUTOR_SPEED_MIN,
  tutorSpeedLabel,
} from '../lib/tutorVoice';
import {
  AVATAR_OPTIONS,
  computeEffectiveWeeklyXp,
  DEFAULT_NOTIFICATION_PREFS,
  FLUUMI_LEVELS,
  getIsoWeekKey,
  getLevelInfoForXp,
  getPlayerNickname,
  getUserTimezone,
} from '../lib/gamification';
import { FluumiBlob, UserAvatar } from './FluumiBlob';
import { DEFAULT_TUTOR_VOICE } from '../lib/tutorVoice';
import {
  LEVEL_LABELS,
  PRESET_INTERESTS,
  PRESET_OBJECTIVES,
  TUTOR_VOICES,
  type NotificationPrefs,
  type ThemePreference,
  type TutorVoice,
  type UserLevelChoice,
  type UserProfile,
} from '../types';

interface ProfileViewProps {
  profile: UserProfile;
  onUpdatePreferences: (updates: {
    displayName?: string;
    nickname?: string;
    avatarId?: string;
    level?: UserLevelChoice;
    interests?: string[];
    objectives?: string[];
    customObjective?: string;
    preferredVoice?: TutorVoice;
    tutorSpeed?: number;
    theme?: ThemePreference;
    soundEnabled?: boolean;
    soundVolume?: number;
    notificationPrefs?: NotificationPrefs;
    publicLeaderboardOptIn?: boolean;
  }) => Promise<void>;
  onOpenAchievements: () => void;
  onExportData: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccountData: () => Promise<void>;
}

const LEVEL_ORDER: UserLevelChoice[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'unknown'];

export function ProfileView({
  profile,
  onUpdatePreferences,
  onOpenAchievements,
  onExportData,
  onSignOut,
  onDeleteAccountData,
}: ProfileViewProps) {
  const [nickname, setNickname] = useState(getPlayerNickname(profile));
  const [avatarId, setAvatarId] = useState(profile.avatarId || 'fluumi_pink');
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [level, setLevel] = useState<UserLevelChoice>(profile.level);
  const [interests, setInterests] = useState<string[]>(profile.interests);
  const [customInterest, setCustomInterest] = useState('');
  const [objectives, setObjectives] = useState<string[]>(profile.objectives);
  const [customObjective, setCustomObjective] = useState(profile.customObjective || '');
  const [soundEnabled, setSoundEnabled] = useState(profile.soundEnabled ?? true);
  const [soundVolume, setSoundVolume] = useState(profile.soundVolume ?? 0.6);
  const [theme, setTheme] = useState<ThemePreference>(profile.theme);
  const [tutorSpeed, setTutorSpeed] = useState<number>(() => resolveTutorSpeed(profile));
  const [sampleLoading, setSampleLoading] = useState(false);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(
    profile.notificationPrefs || DEFAULT_NOTIFICATION_PREFS
  );
  const [publicLeaderboardOptIn, setPublicLeaderboardOptIn] = useState(
    profile.publicLeaderboardOptIn ?? true
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const tz = getUserTimezone(profile);
  const weekKey = getIsoWeekKey(new Date(), tz);
  const levelInfo = getLevelInfoForXp(profile.totalXp || 0);
  const weeklyXp = computeEffectiveWeeklyXp(profile, weekKey);

  function toggleInterest(item: string) {
    setInterests((prev) => {
      if (prev.includes(item)) return prev.filter((x) => x !== item);
      if (prev.length >= 15) return prev;
      return [...prev, item];
    });
  }

  function addCustomInterest() {
    const trimmed = customInterest.trim();
    if (!trimmed) return;
    if (!interests.includes(trimmed) && interests.length < 15) {
      setInterests((prev) => [...prev, trimmed.slice(0, 60)]);
    }
    setCustomInterest('');
  }

  function toggleObjective(item: string) {
    setObjectives((prev) => {
      if (prev.includes(item)) return prev.filter((x) => x !== item);
      if (prev.length >= 10) return prev;
      return [...prev, item];
    });
  }

  async function handleSave() {
    setSaving(true);
    setSavedNotice(false);
    try {
      await onUpdatePreferences({
        nickname: nickname.trim().slice(0, 60) || getPlayerNickname(profile),
        avatarId,
        displayName: displayName.trim() || profile.displayName,
        level,
        interests,
        objectives,
        customObjective: customObjective.trim(),
        preferredVoice: DEFAULT_TUTOR_VOICE,
        tutorSpeed,
        theme,
        soundEnabled,
        soundVolume,
        notificationPrefs,
        publicLeaderboardOptIn,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await onDeleteAccountData();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-8 pb-10 max-w-4xl">
      {/* Profile header */}
      <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <UserAvatar
              avatarId={avatarId}
              photoURL={profile.photoURL}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-[22px] border-2 border-[#16130F] shrink-0"
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#DAAF37] flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md bg-[#FF8FC7] border border-[#16130F] inline-flex items-end justify-center overflow-hidden">
                  <FluumiBlob variant="pink" className="w-4 h-4 translate-y-px" />
                </span>
                {levelInfo.current.title} · Etapa {levelInfo.current.level}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-white">
                {getPlayerNickname(profile)}
              </h1>
              <p className="text-xs text-zinc-400">
                {profile.email}
                {profile.level === 'unknown' && profile.estimatedLevel
                  ? ` · Nível IA: ${profile.estimatedLevel}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAchievements}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0B0B0B] border border-[#DAAF37]/40 hover:border-[#DAAF37] text-[#DAAF37] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Award className="w-4 h-4" />
            Ver Conquistas ({profile.unlockedAchievements?.length || 0})
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10">
            <div className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-[#FFC043]" />
              XP Total
            </div>
            <div className="text-xl font-bold text-white tabular-nums mt-1">
              {(profile.totalXp || 0).toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10">
            <div className="text-[11px] text-zinc-400">XP Semanal</div>
            <div className="text-xl font-bold text-[#FF8A00] tabular-nums mt-1">
              {weeklyXp.toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10">
            <div className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#FF8A00]" />
              Ritmo / Recorde
            </div>
            <div className="text-xl font-bold text-white tabular-nums mt-1">
              {profile.currentStreak || 0}d / {profile.longestStreak || 0}d
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10">
            <div className="text-[11px] text-zinc-400 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-[#DAAF37]" />
              Ultrapassagens
            </div>
            <div className="text-xl font-bold text-white tabular-nums mt-1">
              {profile.overtakeCount || 0}
            </div>
          </div>
        </div>
      </section>

      {/* Journey Ladder */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl tracking-wide text-white">
          Sua jornada
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {FLUUMI_LEVELS.map((lvl) => {
            const reached = (profile.totalXp || 0) >= lvl.minXp;
            const isCurrent = levelInfo.current.level === lvl.level;
            return (
              <div
                key={lvl.level}
                className={`p-3.5 rounded-2xl border ${
                  isCurrent
                    ? 'bg-[#1A1A1D] border-[#FF8A00]'
                    : reached
                    ? 'bg-[#1A1A1D] border-[#DAAF37]/40'
                    : 'bg-[#1A1A1D]/50 border-white/5 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span style={{ color: lvl.accentColor }}>{lvl.badgeCode}</span>
                  <span className="text-zinc-400 tabular-nums">
                    {lvl.minXp.toLocaleString('pt-BR')} XP
                  </span>
                </div>
                <div className="text-sm font-bold text-white mt-1">{lvl.title}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Identity, Avatar & Preferences */}
      <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-6">
        <h2 className="font-display text-2xl tracking-wide text-white">
          Identidade e preferências
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-400">
              Apelido na comunidade
            </label>
            <input
              type="text"
              maxLength={60}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-400">
              Nome de exibição
            </label>
            <input
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
            />
          </div>
        </div>

        {/* Avatar Picker */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">
            Seu Fluumi
          </label>
          <div className="flex flex-wrap gap-3">
            {AVATAR_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAvatarId(opt.id)}
                className={`p-1.5 rounded-2xl border transition-colors cursor-pointer flex flex-col items-center gap-1 w-20 ${
                  avatarId === opt.id
                    ? 'border-[#FF8A00] bg-[#FF8A00]/15'
                    : 'border-white/10 bg-[#0B0B0B] hover:border-white/25'
                }`}
              >
                <span className="w-12 h-12 rounded-xl border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden" style={{ backgroundColor: '#FFF6E3' }}>
                  <FluumiBlob variant={opt.variant} className="w-10 h-10 translate-y-1" />
                </span>
                <span className="text-[10px] font-semibold text-zinc-300 truncate w-full text-center">
                  {opt.label.replace('Fluumi ', '')}
                </span>
              </button>
            ))}
            {profile.photoURL && (
              <button
                type="button"
                onClick={() => setAvatarId('google')}
                className={`p-1.5 rounded-2xl border transition-colors cursor-pointer flex flex-col items-center gap-1 w-20 ${
                  avatarId === 'google'
                    ? 'border-[#FF8A00] bg-[#FF8A00]/15'
                    : 'border-white/10 bg-[#0B0B0B] hover:border-white/25'
                }`}
              >
                <img
                  src={profile.photoURL}
                  alt="Foto Google"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover"
                />
                <span className="text-[10px] font-semibold text-zinc-300">Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Sound & Notifications & Privacy */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10">
          <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#FF8A00]" />
                ) : (
                  <VolumeX className="w-4 h-4 text-zinc-500" />
                )}
                Efeitos sonoros
              </div>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  soundEnabled
                    ? 'bg-[#FF8A00] text-black'
                    : 'bg-white/10 text-zinc-400'
                }`}
              >
                {soundEnabled ? 'Ativados' : 'Mutados'}
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                <span>Volume</span>
                <span>{Math.round(soundVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={soundVolume}
                onChange={(e) => setSoundVolume(Number(e.target.value))}
                disabled={!soundEnabled}
                className="w-full accent-[#FF8A00] cursor-pointer"
              />
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white">Comunidade pública</div>
                <div className="text-[11px] text-zinc-400">
                  Aparecer no ranking da comunidade Fluumi
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPublicLeaderboardOptIn((v) => !v)}
                className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                  publicLeaderboardOptIn
                    ? 'bg-[#FF8A00] text-black'
                    : 'bg-white/10 text-zinc-400'
                }`}
              >
                {publicLeaderboardOptIn ? 'Público' : 'Oculto'}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Bell className="w-4 h-4 text-[#FF8A00]" />
              Avisos do Fluumi
            </div>
            {(
              [
                { key: 'overtaken', label: 'Quando alguém passa você no ranking' },
                { key: 'challenges', label: 'Desafios da semana e em dupla' },
                { key: 'achievements', label: 'Medalhas desbloqueadas' },
                { key: 'streak', label: 'Marcos de ritmo' },
                { key: 'levelUp', label: 'Subida de nível' },
              ] as const
            ).map((item) => {
              const enabled = notificationPrefs[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    setNotificationPrefs((prev) => ({
                      ...prev,
                      [item.key]: !prev[item.key],
                    }))
                  }
                  className="w-full flex items-center justify-between text-left py-1 text-xs cursor-pointer"
                >
                  <span className="text-zinc-300">{item.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      enabled
                        ? 'bg-[#FF8A00]/20 text-[#FFC043]'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    {enabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* English Level */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">Nível de inglês</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {LEVEL_ORDER.map((lvlKey) => {
              const info = LEVEL_LABELS[lvlKey];
              const selected = level === lvlKey;
              return (
                <button
                  key={lvlKey}
                  type="button"
                  onClick={() => setLevel(lvlKey)}
                  className={`min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    lvlKey === 'unknown' ? 'sm:col-span-2' : ''
                  } ${
                    selected
                      ? 'border-[#FF8A00] bg-[#FF8A00]/12'
                      : 'border-white/10 bg-[#0B0B0B] hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-bold text-white">
                    {lvlKey === 'unknown' ? info.title : `${info.code} — ${info.title}`}
                  </div>
                  <div className="text-xs text-zinc-400">{info.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interests */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">
            Interesses pessoais
          </label>
          <div className="flex flex-wrap gap-2">
            {[...PRESET_INTERESTS, ...interests.filter((i) => !(PRESET_INTERESTS as readonly string[]).includes(i))].map(
              (item) => {
                const selected = interests.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleInterest(item)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#FF8A00] bg-[#FF8A00] text-black font-bold'
                        : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {item}
                  </button>
                );
              }
            )}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={customInterest}
              onChange={(e) => setCustomInterest(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomInterest();
                }
              }}
              placeholder="Adicionar assunto personalizado"
              maxLength={60}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
            />
            <button
              type="button"
              onClick={addCustomInterest}
              className="min-h-[42px] px-4 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm font-semibold inline-flex items-center gap-1 hover:bg-white/5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#FF8A00]" />
              Incluir
            </button>
          </div>
        </div>

        {/* Objectives */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">Objetivos</label>
          <div className="flex flex-wrap gap-2">
            {PRESET_OBJECTIVES.map((obj) => {
              const selected = objectives.includes(obj);
              return (
                <button
                  key={obj}
                  type="button"
                  onClick={() => toggleObjective(obj)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#FF8A00] bg-[#FF8A00] text-black font-bold'
                      : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {obj}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={customObjective}
            onChange={(e) => setCustomObjective(e.target.value)}
            placeholder="Objetivo adicional (opcional)"
            maxLength={300}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00] mt-2"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">Aparência</label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'light', label: 'Claro' },
                { id: 'dark', label: 'Escuro' },
                { id: 'system', label: 'Seguir o sistema' },
              ] as { id: ThemePreference; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  theme === opt.id
                    ? 'border-[#FF8A00] bg-[#FF8A00] text-black'
                    : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="profile-tutor-speed"
              className="text-xs font-semibold text-zinc-400 inline-flex items-center gap-1.5"
            >
              <Gauge className="w-4 h-4 text-[#FF8A00]" />
              Velocidade da voz do Fluumi — {tutorSpeed.toFixed(2)}x · {tutorSpeedLabel(tutorSpeed)}
            </label>
            <button
              type="button"
              disabled={sampleLoading}
              onClick={async () => {
                setSampleLoading(true);
                try {
                  await playTutorSample(
                    'Hi! Ready to practice English with me?',
                    DEFAULT_TUTOR_VOICE,
                    tutorSpeed
                  );
                } finally {
                  setSampleLoading(false);
                }
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg border border-white/15 bg-[#0B0B0B] hover:border-[#FF8A00] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {sampleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#FF8A00]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#FF8A00]" />
              )}
              Ouvir amostra
            </button>
          </div>
          <input
            id="profile-tutor-speed"
            type="range"
            min={TUTOR_SPEED_MIN}
            max={TUTOR_SPEED_MAX}
            step={0.05}
            value={tutorSpeed}
            onChange={(e) => setTutorSpeed(clampTutorSpeed(Number(e.target.value)))}
            className="w-full accent-[#FF8A00] cursor-pointer"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setTutorSpeed(
                  LEVEL_TUTOR_PRESETS[effectiveLevelKey(profile.level, profile.estimatedLevel)]
                    .speechRate
                )
              }
              className="text-xs font-semibold text-zinc-400 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              Usar padrão do meu nível (
              {LEVEL_TUTOR_PRESETS[effectiveLevelKey(profile.level, profile.estimatedLevel)].speechRate.toFixed(2)}x)
            </button>
            <span className="text-[11px] text-zinc-500">
              Vale para conversas ao vivo, narração das historinhas e pronúncia das palavras. É
              diferente do volume dos efeitos sonoros acima.
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-zinc-400">
            Voz do Fluumi e narração
          </label>
          <div className="min-h-[46px] text-left px-3.5 py-2 rounded-xl border border-[#FF8A00]/60 bg-[#FF8A00]/8">
            <div className="text-sm font-bold text-white">{TUTOR_VOICES[0].label}</div>
            <div className="text-xs text-zinc-400">{TUTOR_VOICES[0].description}</div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          {savedNotice ? (
            <span className="text-sm text-[#FFC043] font-semibold inline-flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              Alterações salvas
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-[46px] px-6 py-2 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </section>

      {/* Account & Data Management */}
      <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-white">Conta e dados pessoais</h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onExportData}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] hover:bg-white/5 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#FF8A00]" />
            Exportar meus dados (JSON)
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] hover:bg-white/5 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-zinc-400" />
            Sair da conta
          </button>
        </div>

        <div className="pt-3 border-t border-white/10">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-sm text-red-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Apagar todo o meu histórico e dados
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-900 space-y-3">
              <p className="text-sm text-red-300">
                Tem certeza? Isso excluirá permanentemente suas historinhas, palavras guardadas, conversas, XP e histórico.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl border border-white/10 bg-[#0B0B0B] text-white text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={deleting}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                >
                  {deleting ? 'Apagando...' : 'Confirmar exclusão'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
