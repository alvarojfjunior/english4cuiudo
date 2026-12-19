import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Gauge,
  Languages,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Phone,
  PhoneOff,
  Plus,
  RotateCcw,
  Send,
  Turtle,
  Volume2,
  Zap,
} from 'lucide-react';
import { generateConversationSummary, playTutorSample } from '../lib/api';
import { auth } from '../lib/firebase';
import {
  clampTutorSpeed,
  effectiveLevelKey,
  LEVEL_TUTOR_PRESETS,
  resolveTutorSpeed,
  TUTOR_SPEED_MAX,
  TUTOR_SPEED_MIN,
  tutorSpeedLabel,
} from '../lib/tutorVoice';
import { isCardDue } from '../lib/fsrs';
import { FLUUMI_QUOTES, getPlayerNickname, XP_CONFIG } from '../lib/gamification';
import { FluumiBlob } from './FluumiBlob';
import { soundEngine } from '../lib/sound';
import type {
  CefrLevel,
  ConversationSession,
  Lesson,
  TranscriptEntry,
  UserProfile,
  VocabCard,
} from '../types';

interface VoiceCallViewProps {
  profile: UserProfile;
  lessons: Lesson[];
  cards: VocabCard[];
  conversations: ConversationSession[];
  presetLesson: Lesson | null;
  autoStartMode?: 'lesson' | 'free' | null;
  onClearPreset: () => void;
  onSaveConversation: (
    data: Omit<ConversationSession, 'id' | 'userId' | 'createdAt'>,
    estimatedLevel?: CefrLevel,
    meta?: { userTurns: number; eligibleForXp: boolean }
  ) => Promise<ConversationSession>;
  onTutorSpeedChange?: (speed: number) => void;
}

type CallPhase = 'lobby' | 'connecting' | 'active' | 'summarizing' | 'summary';

function downsampleTo16k(buffer: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / 16000;
  const newLength = Math.round(buffer.length / ratio);
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

function formatSeconds(total: number): string {
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceCallView({
  profile,
  lessons,
  cards,
  conversations,
  presetLesson,
  autoStartMode,
  onClearPreset,
  onSaveConversation,
  onTutorSpeedChange,
}: VoiceCallViewProps) {
  const [phase, setPhase] = useState<CallPhase>('lobby');
  const [callMode, setCallMode] = useState<'lesson' | 'free'>(presetLesson ? 'lesson' : 'free');
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(presetLesson);
  const [vocabFocus, setVocabFocus] = useState(false);

  const [tutorSpeed, setTutorSpeed] = useState<number>(() => resolveTutorSpeed(profile));
  const [typedText, setTypedText] = useState('');
  const [sampleLoading, setSampleLoading] = useState(false);
  const [muted, setMuted] = useState(false);
  const [tutorSpeaking, setTutorSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [callError, setCallError] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<ConversationSession | null>(null);
  const [lastWasEligible, setLastWasEligible] = useState<boolean | null>(null);
  const [viewingHistoryItem, setViewingHistoryItem] = useState<ConversationSession | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  transcriptRef.current = transcript;
  const elapsedRef = useRef(elapsedSeconds);
  elapsedRef.current = elapsedSeconds;
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const autoTriggeredRef = useRef(false);

  const dueCount = useMemo(() => cards.filter((c) => isCardDue(c)).length, [cards]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // Suppress gamification sound effects while voice call is active
  useEffect(() => {
    const active = phase === 'connecting' || phase === 'active';
    soundEngine.setCallActive(active);
    return () => {
      soundEngine.setCallActive(false);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'active') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    return () => {
      cleanupAudioAndSocket();
      soundEngine.setCallActive(false);
    };
  }, []);

  useEffect(() => {
    if (presetLesson && autoStartMode === 'lesson' && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      setSelectedLesson(presetLesson);
      setCallMode('lesson');
      void startCall('lesson', presetLesson, false);
    } else if (autoStartMode === 'free' && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      setCallMode('free');
      void startCall('free', null, false);
    }
  }, [presetLesson, autoStartMode]);

  function stopTutorPlayback() {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setTutorSpeaking(false);
  }

  function cleanupAudioAndSocket() {
    stopTutorPlayback();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }

  function appendTranscript(role: 'user' | 'tutor', chunk: string) {
    const clean = chunk;
    if (!clean) return;
    setTranscript((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last && last.role === role) {
        const needsSpace =
          last.text.length > 0 &&
          !last.text.endsWith(' ') &&
          !clean.startsWith(' ') &&
          !/^[.,!?;:]/.test(clean);
        next[next.length - 1] = {
          role,
          text: `${last.text}${needsSpace ? ' ' : ''}${clean}`,
        };
      } else {
        next.push({ role, text: clean.trimStart() });
      }
      return next;
    });
  }

  function playPcm24kChunk(base64Audio: string) {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const float32 = base64ToFloat32(base64Audio);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    setTutorSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setTutorSpeaking(false);
      }
    };

    source.start(startTime);
  }

  function applyTutorSpeed(next: number) {
    const clamped = clampTutorSpeed(next);
    setTutorSpeed(clamped);
    onTutorSpeedChange?.(clamped);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'speed', speechRate: clamped }));
    }
  }

  function sendScaffoldNudge(text: string) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text }));
    }
  }

  function handleSendTyped() {
    const text = typedText.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
    appendTranscript('user', text);
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    setTypedText('');
  }

  async function handlePlaySample() {
    setSampleLoading(true);
    try {
      await playTutorSample(
        'Hi! Ready to practice English with me today?',
        profile.preferredVoice,
        tutorSpeed
      );
    } finally {
      setSampleLoading(false);
    }
  }

  async function startCall(
    mode: 'lesson' | 'free',
    lesson: Lesson | null,
    isVocabFocus: boolean
  ) {
    cleanupAudioAndSocket();
    setCallMode(mode);
    setSelectedLesson(lesson);
    setVocabFocus(isVocabFocus);
    setCallError(null);
    setTranscript([]);
    setElapsedSeconds(0);
    setMuted(false);
    setLastSummary(null);
    setLastWasEligible(null);
    setTypedText('');
    if (Math.abs(tutorSpeed - (profile.tutorSpeed ?? -1)) > 0.001) {
      onTutorSpeedChange?.(tutorSpeed);
    }
    setPhase('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Faça login para usar a IA.');
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/api/live?token=${encodeURIComponent(idToken)}`,
      );
      wsRef.current = ws;

      const dueWords = cards
        .filter((c) => isCardDue(c))
        .slice(0, 8)
        .map((c) => `${c.term} (${c.translation})`);
      const hardWords = cards
        .filter((c) => c.isHardFlag)
        .slice(0, 6)
        .map((c) => c.term);
      const recentWords = cards.slice(0, 6).map((c) => c.term);
      const pastSummaries = conversations.slice(0, 3).map((c) => c.summaryText);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'setup',
            context: {
              userName: getPlayerNickname(profile),
              level: profile.level,
              estimatedLevel: profile.estimatedLevel,
              interests: profile.interests,
              objectives: profile.objectives,
              voiceName: profile.preferredVoice,
              speechRate: tutorSpeed,
              fluumiTitle: profile.fluumiTitle || 'Semente',
              currentStreak: profile.currentStreak ?? 0,
              mode,
              vocabFocus: isVocabFocus,
              lessonTitle: lesson?.title,
              lessonTopic: lesson?.topic,
              lessonExcerpt: lesson ? lesson.paragraphs.slice(0, 2).join(' ') : undefined,
              dueWords,
              hardWords,
              recentWords,
              pastSummaries,
            },
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.connected) {
          setPhase('active');
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
              setUserSpeaking(false);
              return;
            }
            const channelData = e.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < channelData.length; i++) {
              sumSq += channelData[i] * channelData[i];
            }
            const rms = Math.sqrt(sumSq / channelData.length);
            setUserSpeaking(rms > 0.015);

            const pcm16 = downsampleTo16k(channelData, inputCtx.sampleRate);
            const b64 = int16ToBase64(pcm16);
            ws.send(JSON.stringify({ type: 'audio', data: b64 }));
          };

          source.connect(processor);
          processor.connect(inputCtx.destination);
        }

        if (msg.audio) {
          playPcm24kChunk(msg.audio);
        }
        if (msg.interrupted) {
          stopTutorPlayback();
        }
        if (msg.outputTranscript) {
          appendTranscript('tutor', msg.outputTranscript);
        }
        if (msg.inputTranscript) {
          appendTranscript('user', msg.inputTranscript);
        }
        if (msg.error) {
          setCallError(msg.error);
        }
      };

      ws.onerror = () => {
        setCallError('Conexão de voz interrompida. Verifique sua rede e tente novamente.');
      };

      ws.onclose = () => {};
    } catch (err) {
      cleanupAudioAndSocket();
      setPhase('lobby');
      setCallError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Permissão de microfone negada. Libere o acesso ao microfone no navegador para conversar por voz.'
          : err instanceof Error
          ? err.message
          : 'Não foi possível iniciar a conversa.'
      );
    }
  }

  async function handleEndCall() {
    const finalTranscript = [...transcriptRef.current];
    const finalDuration = elapsedRef.current;
    cleanupAudioAndSocket();
    onClearPreset();
    setPhase('summarizing');

    try {
      const targetVocab = [
        ...(selectedLesson?.vocabularyHighlights || []),
        ...cards.slice(0, 10).map((c) => c.term),
      ];

      const summary = await generateConversationSummary({
        mode: callMode,
        lessonTitle: selectedLesson?.title,
        durationSeconds: finalDuration,
        transcript: finalTranscript,
        userLevel:
          profile.level === 'unknown'
            ? profile.estimatedLevel || 'unknown'
            : profile.level,
        targetVocab,
      });

      const userTurns =
        summary.userTurns ?? finalTranscript.filter((t) => t.role === 'user').length;
      const eligible =
        summary.eligibleForXp ??
        (finalDuration >= XP_CONFIG.CONVERSATION_MIN_SECONDS &&
          userTurns >= XP_CONFIG.CONVERSATION_MIN_USER_TURNS);

      const saved = await onSaveConversation(
        {
          mode: callMode,
          lessonId: selectedLesson?.id,
          lessonTitle: selectedLesson?.title,
          durationSeconds: finalDuration,
          topics: summary.topics || [],
          practicedVocabulary: summary.practicedVocabulary || [],
          corrections: summary.corrections || [],
          improvements: summary.improvements || [],
          nextSuggestions: summary.nextSuggestions || [],
          summaryText: summary.summaryText || 'Sessão registrada.',
          transcript: finalTranscript.slice(0, 120),
        },
        profile.level === 'unknown' ? summary.estimatedCefrLevel : undefined,
        { userTurns, eligibleForXp: eligible }
      );

      setLastSummary(saved);
      setLastWasEligible(eligible);
      setPhase('summary');
    } catch (err) {
      setCallError(
        err instanceof Error
          ? err.message
          : 'Conversa encerrada, mas não foi possível gerar o resumo.'
      );
      setPhase('lobby');
    }
  }

  function sendPortugueseHelpNudge() {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: 'Could you briefly explain what you just said in Brazilian Portuguese, and then continue in English?',
        })
      );
    }
  }

  // DISTRACTION-FREE FULL-SCREEN ACTIVE / CONNECTING CALL UI
  if (phase === 'connecting' || phase === 'active') {
    const statusText =
      phase === 'connecting'
        ? 'Chamando o Fluumi…'
        : muted
        ? 'Microfone silenciado'
        : tutorSpeaking
        ? 'Fluumi falando'
        : userSpeaking
        ? 'Ouvindo você…'
        : 'Conectado · pode falar';

    return (
      <div className="fixed inset-0 z-50 bg-[#0B0B0B] text-white flex flex-col justify-between p-5 sm:p-8">
        {/* Top Call Header */}
        <div className="max-w-2xl w-full mx-auto flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#FF8A00]">
              {callMode === 'lesson' && selectedLesson
                ? `Conversa da lição · ${selectedLesson.level}`
                : vocabFocus
                ? 'Praticando palavrinhas por voz'
                : 'Conversando com o Fluumi'}
            </div>
            <h2 className="text-base font-bold truncate text-white">
              {selectedLesson ? selectedLesson.title : 'Fluumi'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#1A1A1D] border border-white/10"
              title="Velocidade da voz do Fluumi"
            >
              <button
                type="button"
                onClick={() => applyTutorSpeed(tutorSpeed - 0.15)}
                disabled={phase !== 'active' || tutorSpeed <= TUTOR_SPEED_MIN}
                aria-label="Diminuir a velocidade da voz do Fluumi"
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-300 hover:text-[#FF8A00] disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold tabular-nums text-[#FFC043] inline-flex items-center gap-1 min-w-[52px] justify-center">
                <Gauge className="w-3.5 h-3.5" />
                {tutorSpeed.toFixed(2).replace(/0$/, '')}x
              </span>
              <button
                type="button"
                onClick={() => applyTutorSpeed(tutorSpeed + 0.15)}
                disabled={phase !== 'active' || tutorSpeed >= TUTOR_SPEED_MAX}
                aria-label="Aumentar a velocidade da voz do Fluumi"
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-300 hover:text-[#FF8A00] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="text-sm font-mono font-bold tabular-nums text-[#FFC043] px-3 py-1.5 rounded-xl bg-[#1A1A1D] border border-white/10">
              {formatSeconds(elapsedSeconds)}
            </div>
          </div>
        </div>

        {/* Center Fluumi avatar & audio wave */}
        <div className="max-w-2xl w-full mx-auto flex-1 flex flex-col items-center justify-center gap-5 min-h-0 py-3">
          <div className="relative flex items-center justify-center">
            <div
              className={`w-36 h-36 sm:w-44 sm:h-44 rounded-full p-1.5 transition-transform duration-300 ${
                tutorSpeaking
                  ? 'bg-[#FF8A00] animate-voice-orb'
                  : userSpeaking && !muted
                  ? 'bg-[#FFC043]'
                  : 'bg-white/15'
              }`}
            >
              <span className="w-full h-full rounded-full bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden">
                <FluumiBlob
                  variant="pink"
                  mood={tutorSpeaking ? 'open' : 'calm'}
                  className="w-[85%] translate-y-2"
                />
              </span>
            </div>
          </div>

          {/* Pulsing pink audio wave bars */}
          <div className="flex items-center justify-center gap-1.5 h-8" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((bar) => (
              <span
                key={bar}
                className={`w-1.5 rounded-full transition-all ${
                  tutorSpeaking || (userSpeaking && !muted)
                    ? 'h-7 bg-[#FF8A00] animate-bar-wave'
                    : 'h-2 bg-white/20'
                }`}
                style={{
                  animationDelay: `${bar * 90}ms`,
                }}
              />
            ))}
          </div>

          <div className="text-center space-y-1">
            <p className="text-sm font-bold text-white">{statusText}</p>
            <p className="text-xs text-zinc-400">
              Você pode falar ou interromper naturalmente a qualquer momento.
            </p>
          </div>

          {callError && (
            <p className="text-xs text-red-400 text-center max-w-md">{callError}</p>
          )}

          {/* Live Scrolling Transcript */}
          <div className="w-full flex-1 min-h-[120px] max-h-[250px] overflow-y-auto rounded-2xl bg-[#1A1A1D] border border-white/10 p-4 space-y-3">
            {transcript.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                A transcrição em tempo real aparecerá aqui conforme vocês conversam.
              </p>
            ) : (
              transcript.map((entry, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    entry.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <span className="text-[11px] text-zinc-400 mb-0.5">
                    {entry.role === 'user' ? 'Você' : 'Fluumi'}
                  </span>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                      entry.role === 'user'
                        ? 'border-2 border-[#16130F] bg-[#FF8A00] font-medium text-black'
                        : 'border-2 border-[#16130F] bg-[#FFFBF2] text-[#16130F]'
                    }`}
                  >
                    {entry.text}
                  </div>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* Bottom Phone Call Controls */}
        <div className="max-w-2xl w-full mx-auto flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                applyTutorSpeed(tutorSpeed - 0.15);
                sendScaffoldNudge(
                  'Please speak more slowly from now on, with shorter and simpler sentences.'
                );
              }}
              disabled={phase !== 'active'}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1A1A1D] border border-white/10 hover:border-white/25 text-xs text-zinc-300 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Turtle className="w-4 h-4 text-[#FF8A00]" />
              Mais devagar
            </button>
            <button
              type="button"
              onClick={() =>
                sendScaffoldNudge(
                  'Please use simpler words, and briefly explain any new word in Portuguese.'
                )
              }
              disabled={phase !== 'active'}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1A1A1D] border border-white/10 hover:border-white/25 text-xs text-zinc-300 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-[#FF8A00]" />
              Mais simples
            </button>
            <button
              type="button"
              onClick={() =>
                sendScaffoldNudge(
                  'Please repeat what you just said, more simply and slowly, then ask me a simple check question.'
                )
              }
              disabled={phase !== 'active'}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1A1A1D] border border-white/10 hover:border-white/25 text-xs text-zinc-300 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#FF8A00]" />
              Repete, por favor
            </button>
            <button
              type="button"
              onClick={sendPortugueseHelpNudge}
              disabled={phase !== 'active'}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1A1A1D] border border-white/10 hover:border-white/25 text-xs text-zinc-300 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Languages className="w-4 h-4 text-[#FF8A00]" />
              Em português
            </button>
          </div>

          <form
            className="w-full flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendTyped();
            }}
          >
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              disabled={phase !== 'active'}
              placeholder="Digite sua mensagem se não puder falar agora…"
              aria-label="Digite sua mensagem para o tutor"
              className="flex-1 min-w-0 min-h-[44px] px-4 py-2 rounded-xl bg-[#1A1A1D] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF8A00] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={phase !== 'active' || !typedText.trim()}
              aria-label="Enviar mensagem digitada"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#FF8A00] text-black hover:bg-[#e67c00] disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="flex items-center justify-center gap-6 pt-1">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Ativar microfone' : 'Silenciar microfone'}
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                muted
                  ? 'bg-[#1A1A1D] border-red-500/60 text-red-400'
                  : 'bg-[#1A1A1D] border-white/15 text-white hover:border-[#FF8A00]'
              }`}
            >
              {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>

            <button
              type="button"
              onClick={() => void handleEndCall()}
              aria-label="Encerrar conversa"
              className="h-14 px-7 rounded-full bg-red-600 hover:bg-red-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
              Encerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SUMMARIZING LOADING SCREEN
  if (phase === 'summarizing') {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center gap-4">
        <Loader2 className="w-8 h-8 animate-spin text-[#FF8A00]" />
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-white">
            O Fluumi está organizando nossa conversa…
          </h2>
          <p className="text-sm text-zinc-400">
            Separando as palavrinhas praticadas e os ajustes gentis para você.
          </p>
        </div>
      </div>
    );
  }

  // SUMMARY VIEW
  const summaryToShow = phase === 'summary' ? lastSummary : viewingHistoryItem;
  if (summaryToShow) {
    return (
      <div className="space-y-6 pb-8 max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-zinc-400 tabular-nums">
              Resumo da conversação · {formatSeconds(summaryToShow.durationSeconds)}
              {summaryToShow.lessonTitle ? ` · ${summaryToShow.lessonTitle}` : ''}
            </div>
            <h1 className="font-display text-3xl text-white">
              O que o Fluumi achou
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              setPhase('lobby');
              setLastSummary(null);
              setLastWasEligible(null);
              setViewingHistoryItem(null);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-white/10 bg-[#1A1A1D] text-white text-sm font-semibold hover:bg-white/5 cursor-pointer"
          >
            Voltar
          </button>
        </div>

        {phase === 'summary' && lastWasEligible !== null && (
          <div
            className={`p-4 rounded-2xl border flex items-center gap-3 text-sm ${
              lastWasEligible
                ? 'bg-[#FF8A00]/12 border-[#FF8A00]/50 text-[#FFC043] font-semibold'
                : 'bg-[#1A1A1D] border-white/10 text-zinc-300'
            }`}
          >
            <Zap className="w-5 h-5 text-[#FF8A00] shrink-0" />
            <span>
              {lastWasEligible
                ? `Que conversa boa! Você garantiu +${XP_CONFIG.CONVERSATION_ELIGIBLE} XP e completou o momentinho de conversar.`
                : 'Conversa salva! Para valer XP e manter seu ritmo, converse por pelo menos 3 minutos com 5+ falas.'}
            </span>
          </div>
        )}

        <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-6">
          <p className="text-sm sm:text-base text-zinc-200 leading-relaxed">
            {summaryToShow.summaryText}
          </p>

          {summaryToShow.topics.length > 0 && (
            <div className="space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Assuntos abordados
              </h2>
              <p className="text-sm text-white">{summaryToShow.topics.join(' · ')}</p>
            </div>
          )}

          {summaryToShow.practicedVocabulary.length > 0 && (
            <div className="space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Vocabulário praticado
              </h2>
              <p className="text-sm font-semibold text-[#FFC043]">
                {summaryToShow.practicedVocabulary.join(' · ')}
              </p>
            </div>
          )}

          {summaryToShow.corrections.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Correções e ajustes naturais
              </h2>
              <div className="space-y-2.5">
                {summaryToShow.corrections.map((corr, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-1"
                  >
                    <div className="text-sm">
                      <span className="line-through text-zinc-500 mr-2">{corr.original}</span>
                      <span className="font-bold text-[#FFC043]">{corr.corrected}</span>
                    </div>
                    <p className="text-xs text-zinc-400">{corr.explanationPt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-white/10">
            {summaryToShow.improvements.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Pontos de melhoria
                </h2>
                <ul className="space-y-1.5 text-sm text-zinc-300 list-disc pl-4">
                  {summaryToShow.improvements.map((imp, idx) => (
                    <li key={idx}>{imp}</li>
                  ))}
                </ul>
              </div>
            )}

            {summaryToShow.nextSuggestions.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Próximos passinhos
                </h2>
                <ul className="space-y-1.5 text-sm text-zinc-300 list-disc pl-4">
                  {summaryToShow.nextSuggestions.map((sug, idx) => (
                    <li key={idx}>{sug}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // LOBBY VIEW
  return (
    <div className="space-y-8 pb-8">
      <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5">
        <span className="w-24 h-24 rounded-[24px] bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden shrink-0">
          <FluumiBlob variant="pink" mood="happy" className="w-20 h-20 translate-y-1.5" />
        </span>
        <div className="space-y-1.5 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FFC043]">
            <Zap className="w-3.5 h-3.5 fill-current" />
            +{XP_CONFIG.CONVERSATION_ELIGIBLE} XP (mínimo 3 min + 5 falas)
          </div>
          <h1 className="font-display text-3xl sm:text-4xl text-white">
            Conversar com o Fluumi
          </h1>
          <p className="text-sm text-zinc-400">
            "{FLUUMI_QUOTES.voiceLobby[0]}"
          </p>
        </div>
      </div>

      {callError && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-red-950/40 border border-red-900 text-sm text-red-300"
        >
          {callError}
        </div>
      )}

      {/* Tutor speaking speed — defaults from the learner's level, adjustable anytime */}
      <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-bold text-white inline-flex items-center gap-2">
              <Gauge className="w-4 h-4 text-[#FF8A00]" />
              Velocidade da voz do Fluumi
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Para o seu nível{' '}
              <span className="font-semibold text-zinc-200">
                {effectiveLevelKey(profile.level, profile.estimatedLevel)}
              </span>{' '}
              começamos em{' '}
              {LEVEL_TUTOR_PRESETS[effectiveLevelKey(profile.level, profile.estimatedLevel)].speechRate.toFixed(2)}x
              {profile.tutorSpeed === undefined ? ' (padrão do nível)' : ''}. Você pode mudar
              agora ou durante a conversa, sem precisar desligar.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handlePlaySample()}
            disabled={sampleLoading}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-white/15 bg-[#0B0B0B] hover:border-[#FF8A00] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sampleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#FF8A00]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#FF8A00]" />
            )}
            Ouvir amostra
          </button>
        </div>
        <div className="flex items-center gap-3">
          <Turtle className="w-5 h-5 text-zinc-400 shrink-0" />
          <input
            type="range"
            min={TUTOR_SPEED_MIN}
            max={TUTOR_SPEED_MAX}
            step={0.05}
            value={tutorSpeed}
            onChange={(e) => setTutorSpeed(clampTutorSpeed(Number(e.target.value)))}
            aria-label="Velocidade da voz do Fluumi"
            className="flex-1 accent-[#FF8A00] cursor-pointer"
          />
          <span className="text-sm font-bold tabular-nums text-[#FFC043] min-w-[96px] text-right">
            {tutorSpeed.toFixed(2)}x · {tutorSpeedLabel(tutorSpeed)}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0.7, 0.85, 1.0, 1.15].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setTutorSpeed(preset)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                Math.abs(tutorSpeed - preset) < 0.001
                  ? 'border-[#FF8A00] bg-[#FF8A00] text-black'
                  : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:border-white/25'
              }`}
            >
              {preset.toFixed(2)}x · {tutorSpeedLabel(preset)}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              setTutorSpeed(
                LEVEL_TUTOR_PRESETS[effectiveLevelKey(profile.level, profile.estimatedLevel)]
                  .speechRate
              )
            }
            className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white underline underline-offset-2 cursor-pointer self-center"
          >
            Usar padrão do meu nível
          </button>
        </div>
      </section>

      {/* Primary Voice Options */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#FF8A00]/15 text-[#FF8A00] flex items-center justify-center">
              <Phone className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-white">Uma conversa livre</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              O Fluumi puxa papo sobre o que você gosta e se ajusta ao seu nível em tempo real.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void startCall('free', null, false)}
            className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            Começar a conversar
          </button>
        </div>

        <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-[#0B0B0B] border border-white/10 text-[#FFC043] flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-white">Praticar palavrinhas falando</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Um papo leve com as palavras que estão esperando por você ({dueCount} para revisitar).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void startCall('free', null, true)}
            className="w-full min-h-[48px] px-5 py-2.5 rounded-xl border border-white/15 bg-[#0B0B0B] hover:border-[#FF8A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4 text-[#FF8A00]" />
            Conversar praticando palavras
          </button>
        </div>
      </div>

      {/* Lesson-based conversation */}
      {lessons.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-white">Conversar sobre uma historinha</h2>
          <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl divide-y divide-white/5 overflow-hidden">
            {lessons.slice(0, 5).map((lesson) => (
              <button
                key={lesson.id}
                type="button"
                onClick={() => void startCall('lesson', lesson, false)}
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#0B0B0B] border border-white/10 text-[#FF8A00] flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-zinc-400">
                      Nível {lesson.level} · {lesson.topic}
                      {lesson.conversationCompleted ? ' · Já praticada' : ''}
                    </div>
                    <div className="text-sm font-bold text-white truncate">{lesson.title}</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Past Conversation Summaries */}
      {conversations.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-white">Histórico de conversas</h2>
          <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl divide-y divide-white/5 overflow-hidden">
            {conversations.slice(0, 8).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setViewingHistoryItem(conv)}
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-zinc-400 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#FF8A00]" />
                    <span>{formatSeconds(conv.durationSeconds)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">
                      {conv.lessonTitle || conv.topics[0] || 'Conversa livre'}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-300 line-clamp-2">{conv.summaryText}</p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-[#DAAF37] shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
