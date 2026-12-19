import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  explainWordInContext,
  generateReading,
  synthesizeSpeech,
} from '../lib/api';
import { buildNewVocabCardPayload, normalizeTerm } from '../lib/fsrs';
import { resolveTutorSpeed } from '../lib/tutorVoice';
import { XP_CONFIG } from '../lib/gamification';
import type {
  Lesson,
  UserProfile,
  VocabCard,
  WordExplanation,
} from '../types';

interface ReadingViewProps {
  profile: UserProfile;
  lessons: Lesson[];
  cards: VocabCard[];
  activeLessonId: string | null;
  suggestedTopic?: string;
  onSelectLesson: (lessonId: string | null) => void;
  onCreateLesson: (data: {
    title: string;
    topic: string;
    level: Lesson['level'];
    estimatedMinutes: number;
    paragraphs: string[];
    vocabularyHighlights: string[];
  }) => Promise<Lesson>;
  onUpdateLessonProgress: (
    lessonId: string,
    updates: Partial<Pick<Lesson, 'readingCompleted' | 'vocabPracticed' | 'conversationCompleted'>>
  ) => Promise<void>;
  onDeleteLesson: (lessonId: string) => Promise<void>;
  onAddCard: (
    card: Omit<VocabCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<VocabCard>;
  onStartVoiceForLesson: (lesson: Lesson) => void;
  onGoToDeck: () => void;
}

const SPEEDS = [0.8, 1, 1.15, 1.3] as const;

export function ReadingView({
  profile,
  lessons,
  cards,
  activeLessonId,
  suggestedTopic,
  onSelectLesson,
  onCreateLesson,
  onUpdateLessonProgress,
  onDeleteLesson,
  onAddCard,
  onStartVoiceForLesson,
  onGoToDeck,
}: ReadingViewProps) {
  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) || null,
    [lessons, activeLessonId]
  );

  const [customTopic, setCustomTopic] = useState(suggestedTopic || '');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Word / Phrase lookup state
  const [phraseMode, setPhraseMode] = useState(false);
  const [phraseAnchor, setPhraseAnchor] = useState<{ pIdx: number; wIdx: number } | null>(null);
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<WordExplanation | null>(null);
  const [addingCard, setAddingCard] = useState(false);
  const [wordAudioLoading, setWordAudioLoading] = useState(false);

  // TTS narration state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [activeParaIndex, setActiveParaIndex] = useState<number | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(() => {
    const target = resolveTutorSpeed(profile);
    return SPEEDS.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), SPEEDS[1]);
  });

  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const playbackCancelledRef = useRef(false);
  const speedRef = useRef(playbackSpeed);
  speedRef.current = playbackSpeed;

  useEffect(() => {
    if (suggestedTopic && !customTopic) {
      setCustomTopic(suggestedTopic);
    }
  }, [suggestedTopic]);

  useEffect(() => {
    stopAudio();
    setExplanation(null);
    setSelectedText(null);
    setPhraseAnchor(null);
    setPhraseMode(false);
    setTtsError(null);
  }, [activeLessonId]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  function stopAudio() {
    playbackCancelledRef.current = true;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    setIsPlaying(false);
    setIsPaused(false);
    setTtsLoading(false);
    setActiveParaIndex(null);
  }

  async function fetchParagraphAudioUrl(lesson: Lesson, idx: number): Promise<string> {
    const key = `${lesson.id}:${idx}:${profile.preferredVoice}`;
    const cached = audioCacheRef.current.get(key);
    if (cached) return cached;

    const text = lesson.paragraphs[idx];
    const res = await synthesizeSpeech({ text, voice: profile.preferredVoice });
    const url = `data:${res.mimeType};base64,${res.audioBase64}`;
    audioCacheRef.current.set(key, url);
    return url;
  }

  async function playFromParagraph(startIndex: number) {
    if (!activeLesson) return;
    stopAudio();
    playbackCancelledRef.current = false;
    setTtsError(null);

    const playNext = async (idx: number) => {
      if (playbackCancelledRef.current || !activeLesson || idx >= activeLesson.paragraphs.length) {
        setIsPlaying(false);
        setIsPaused(false);
        setActiveParaIndex(null);
        return;
      }

      setActiveParaIndex(idx);
      setTtsLoading(true);
      try {
        const audioUrl = await fetchParagraphAudioUrl(activeLesson, idx);
        if (playbackCancelledRef.current) return;

        if (idx + 1 < activeLesson.paragraphs.length) {
          void fetchParagraphAudioUrl(activeLesson, idx + 1).catch(() => {});
        }

        const audio = new Audio(audioUrl);
        audio.playbackRate = speedRef.current;
        audioElRef.current = audio;

        audio.onended = () => {
          if (!playbackCancelledRef.current) {
            void playNext(idx + 1);
          }
        };
        audio.onerror = () => {
          if (!playbackCancelledRef.current) {
            setTtsError('Erro ao reproduzir áudio da narração.');
            stopAudio();
          }
        };

        setTtsLoading(false);
        setIsPlaying(true);
        setIsPaused(false);
        await audio.play();
      } catch (err) {
        if (!playbackCancelledRef.current) {
          setTtsError(err instanceof Error ? err.message : 'Erro ao gerar narração.');
          stopAudio();
        }
      }
    };

    await playNext(startIndex);
  }

  function handlePlayPauseToggle() {
    if (ttsLoading) return;
    if (!isPlaying && !isPaused) {
      void playFromParagraph(activeParaIndex ?? 0);
      return;
    }
    const el = audioElRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      setIsPaused(true);
    } else {
      el.playbackRate = playbackSpeed;
      void el.play();
      setIsPlaying(true);
      setIsPaused(false);
    }
  }

  function handleCycleSpeed() {
    const idx = SPEEDS.indexOf(playbackSpeed as (typeof SPEEDS)[number]);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackSpeed(next);
    if (audioElRef.current) {
      audioElRef.current.playbackRate = next;
    }
  }

  async function handleGenerateReading(topicOverride?: string) {
    setGenerating(true);
    setGenError(null);
    try {
      const learningWords = cards
        .filter((c) => c.fsrsState !== 2 || c.isHardFlag)
        .slice(0, 8)
        .map((c) => c.term);

      const generated = await generateReading({
        level: profile.level,
        estimatedLevel: profile.estimatedLevel,
        interests: profile.interests,
        objectives: profile.objectives,
        customObjective: profile.customObjective,
        customTopic: (topicOverride ?? customTopic).trim(),
        recentTitles: lessons.slice(0, 6).map((l) => l.title),
        learningWords,
      });

      const created = await onCreateLesson(generated);
      setCustomTopic('');
      onSelectLesson(created.id);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Não foi possível gerar a leitura.');
    } finally {
      setGenerating(false);
    }
  }

  async function lookupSelection(selection: string, sentenceContext: string) {
    if (!activeLesson) return;
    const cleaned = selection.trim().replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '');
    if (!cleaned) return;

    setSelectedText(cleaned);
    setExplanation(null);
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await explainWordInContext({
        selection: cleaned,
        sentenceContext,
        articleTitle: activeLesson.title,
        userLevel: activeLesson.level,
      });
      setExplanation(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Erro ao consultar expressão.');
    } finally {
      setLookupLoading(false);
    }
  }

  function extractSentenceContext(paragraph: string, target: string): string {
    const sentences = paragraph.match(/[^.!?]+[.!?]*/g) || [paragraph];
    const lowerTarget = target.toLowerCase();
    const match = sentences.find((s) => s.toLowerCase().includes(lowerTarget));
    return (match || paragraph).trim();
  }

  function handleWordClick(pIdx: number, wIdx: number, tokens: string[], paragraph: string) {
    const rawToken = tokens[wIdx];
    const cleanWord = rawToken.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '');
    if (!cleanWord) return;

    if (phraseMode) {
      if (!phraseAnchor || phraseAnchor.pIdx !== pIdx) {
        setPhraseAnchor({ pIdx, wIdx });
        return;
      }
      const start = Math.min(phraseAnchor.wIdx, wIdx);
      const end = Math.max(phraseAnchor.wIdx, wIdx);
      const phrase = tokens
        .slice(start, end + 1)
        .join('')
        .trim();
      setPhraseAnchor(null);
      setPhraseMode(false);
      void lookupSelection(phrase, extractSentenceContext(paragraph, phrase));
      return;
    }

    void lookupSelection(cleanWord, extractSentenceContext(paragraph, cleanWord));
  }

  function handleParagraphMouseUp(paragraph: string) {
    const sel = window.getSelection()?.toString().trim() || '';
    if (sel && sel.split(/\s+/).length >= 2 && sel.length <= 120) {
      void lookupSelection(sel, extractSentenceContext(paragraph, sel));
    }
  }

  async function handleSpeakWord(text: string) {
    setWordAudioLoading(true);
    try {
      const res = await synthesizeSpeech({
        text,
        voice: profile.preferredVoice,
        rate: resolveTutorSpeed(profile),
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = 'en-US';
        utt.rate = resolveTutorSpeed(profile);
        window.speechSynthesis.speak(utt);
      }
    } finally {
      setWordAudioLoading(false);
    }
  }

  const existingMatchingCard = useMemo(() => {
    if (!explanation) return null;
    const norm = normalizeTerm(explanation.term);
    return cards.find((c) => c.normalizedTerm === norm) || null;
  }, [explanation, cards]);

  async function handleAddExplanationToDeck() {
    if (!explanation || !activeLesson || existingMatchingCard) return;
    setAddingCard(true);
    try {
      const payload = buildNewVocabCardPayload({
        term: explanation.term,
        translation: explanation.translation,
        contextMeaning: explanation.contextMeaning,
        example: explanation.example,
        pronunciation: explanation.pronunciation,
        partOfSpeech: explanation.partOfSpeech,
        sourceLessonId: activeLesson.id,
        sourceLessonTitle: activeLesson.title,
      });
      await onAddCard(payload);
    } finally {
      setAddingCard(false);
    }
  }

  // LIST VIEW
  if (!activeLesson) {
    return (
      <div className="space-y-8 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl sm:text-4xl tracking-wide text-white">
              Historinhas para você
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl">
              Textos curtinhos e inéditos para o seu nível. Toque em qualquer palavra para ver a tradução no contexto — e ganhe +{XP_CONFIG.READING_COMPLETED} XP ao terminar.
            </p>
          </div>
        </div>

        {/* New Reading Generator */}
        <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">
              Criar uma historinha nova
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400">
              Deixe em branco para o Fluumi escolher um tema com a sua cara, ou digite um assunto.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleGenerateReading();
                }
              }}
              placeholder="Ex.: Uma viagem de trem, café em Lisboa, IA no trabalho..."
              maxLength={140}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
            />
            <button
              type="button"
              onClick={() => void handleGenerateReading()}
              disabled={generating}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Criando sua historinha…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Criar historinha
                </>
              )}
            </button>
          </div>

          {profile.interests.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {profile.interests.slice(0, 5).map((interest) => (
                <button
                  key={interest}
                  type="button"
                  onClick={() => setCustomTopic(interest)}
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-white/10 bg-[#0B0B0B] text-xs text-zinc-300 hover:border-[#FF8A00]/60 hover:text-white transition-colors cursor-pointer"
                >
                  {interest}
                </button>
              ))}
            </div>
          )}

          {genError && (
            <p className="text-sm text-red-400" role="alert">
              {genError}
            </p>
          )}
        </section>

        {/* Saved Lessons History */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Suas historinhas</h2>
            <span className="text-xs text-zinc-400 tabular-nums">
              {lessons.length} {lessons.length === 1 ? 'historinha' : 'historinhas'}
            </span>
          </div>

          {lessons.length === 0 ? (
            <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-8 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-[#FF8A00] mx-auto" />
              <p className="text-sm font-bold text-white">Nenhuma historinha por aqui ainda</p>
              <p className="text-sm text-zinc-400">
                Toque em "Criar historinha" acima para receber seu primeiro texto em inglês.
              </p>
            </div>
          ) : (
            <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl divide-y divide-white/5 overflow-hidden">
              {lessons.map((lesson) => {
                const doneCount = [
                  lesson.readingCompleted,
                  lesson.vocabPracticed,
                  lesson.conversationCompleted,
                ].filter(Boolean).length;
                return (
                  <div
                    key={lesson.id}
                    className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectLesson(lesson.id)}
                      className="flex-1 text-left min-w-0 space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <span className="font-bold text-[#FF8A00]">
                          Nível {lesson.level}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{lesson.topic}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums whitespace-nowrap">
                          {lesson.estimatedMinutes} min
                        </span>
                        {!lesson.readingCompleted && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#FFC043] font-bold whitespace-nowrap">
                              +{XP_CONFIG.READING_COMPLETED} XP
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-white truncate">
                        {lesson.title}
                      </h3>
                      <p className="text-xs text-zinc-400 tabular-nums">
                        Progresso: {doneCount}/3 etapas
                        {lesson.readingCompleted ? ' · Leitura concluída' : ''}
                        {lesson.conversationCompleted ? ' · Voz concluída' : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteLesson(lesson.id)}
                      aria-label={`Excluir ${lesson.title}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:text-red-400 hover:bg-red-950/30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ACTIVE READING VIEW
  return (
    <div className="space-y-5 pb-8">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            stopAudio();
            onSelectLesson(null);
          }}
          className="min-h-[44px] px-3 -ml-2 rounded-xl text-sm font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Todas as historinhas
        </button>

        <div className="flex items-center gap-2">
          {!activeLesson.readingCompleted && (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FF8A00]/15 border border-[#FF8A00]/40 text-xs font-bold text-[#FFC043] tabular-nums">
              <Zap className="w-3.5 h-3.5 fill-current" />
              +{XP_CONFIG.READING_COMPLETED} XP ao concluir
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setPhraseMode((v) => !v);
              setPhraseAnchor(null);
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              phraseMode
                ? 'border-[#FF8A00] bg-[#FF8A00] text-black'
                : 'border-white/10 bg-[#1A1A1D] text-zinc-300 hover:text-white'
            }`}
          >
            {phraseMode
              ? phraseAnchor
                ? 'Toque no fim da expressão'
                : 'Toque no início da expressão'
              : 'Selecionar expressão'}
          </button>
        </div>
      </div>

      {/* Lesson 3-stage flexible bar */}
      <div className="bg-[#1A1A1D] border border-white/10 rounded-2xl p-3">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() =>
              void onUpdateLessonProgress(activeLesson.id, {
                readingCompleted: !activeLesson.readingCompleted,
              })
            }
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
              activeLesson.readingCompleted
                ? 'border-[#DAAF37]/60 bg-[#DAAF37]/15 text-[#DAAF37]'
                : 'border-[#FF8A00]/50 bg-[#FF8A00]/15 text-[#FFC043]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">1. Ler</span>
          </button>

          <button
            type="button"
            onClick={onGoToDeck}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
              activeLesson.vocabPracticed
                ? 'border-[#DAAF37]/60 bg-[#DAAF37]/15 text-[#DAAF37]'
                : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:text-white'
            }`}
          >
            <span className="truncate">2. Palavras</span>
          </button>

          <button
            type="button"
            onClick={() => onStartVoiceForLesson(activeLesson)}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
              activeLesson.conversationCompleted
                ? 'border-[#DAAF37]/60 bg-[#DAAF37]/15 text-[#DAAF37]'
                : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:text-white'
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span className="truncate">3. Conversa</span>
          </button>
        </div>
      </div>

      {/* TTS Narration Player */}
      <div className="bg-[#1A1A1D] border border-white/10 rounded-2xl p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPauseToggle}
              disabled={ttsLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {ttsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {ttsLoading
                  ? 'Preparando voz...'
                  : isPlaying
                  ? 'Pausar'
                  : isPaused
                  ? 'Continuar'
                  : 'Ouvir texto'}
              </span>
            </button>

            {(isPlaying || isPaused || activeParaIndex !== null) && (
              <button
                type="button"
                onClick={() => void playFromParagraph(0)}
                aria-label="Reiniciar narração"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#0B0B0B] hover:bg-white/5 text-zinc-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {activeParaIndex !== null && (
              <span className="text-xs text-zinc-400 tabular-nums">
                Trecho {activeParaIndex + 1} de {activeLesson.paragraphs.length}
              </span>
            )}
            <button
              type="button"
              onClick={handleCycleSpeed}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-white/10 bg-[#0B0B0B] text-xs font-mono font-bold text-[#FFC043] tabular-nums hover:border-[#FF8A00] transition-colors cursor-pointer"
            >
              {playbackSpeed}x
            </button>
          </div>
        </div>

        {ttsError && <p className="text-xs text-red-400">{ttsError}</p>}
      </div>

      {/* Article Content */}
      <article className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-6 sm:p-10 space-y-6">
        <header className="space-y-2 border-b border-white/10 pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="font-bold text-[#FF8A00]">Nível {activeLesson.level}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLesson.topic}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{activeLesson.estimatedMinutes} min de leitura</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
            {activeLesson.title}
          </h1>
          <p className="text-xs text-zinc-400">
            Toque em qualquer palavra (ou selecione um trecho) para ver a tradução no contexto e guardar nas suas palavras.
          </p>
        </header>

        <div className="space-y-5 font-serif text-lg sm:text-[19px] leading-[1.82] text-zinc-100">
          {activeLesson.paragraphs.map((paragraph, pIdx) => {
            const tokens = paragraph.split(/(\s+)/);
            const isActivePara = activeParaIndex === pIdx;
            return (
              <div
                key={pIdx}
                onMouseUp={() => handleParagraphMouseUp(paragraph)}
                className={`group relative rounded-xl p-3 -mx-3 transition-colors ${
                  isActivePara
                    ? 'bg-[#FF8A00]/12 ring-1 ring-[#FF8A00]/50'
                    : 'hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start gap-2">
                  <p className="flex-1">
                    {tokens.map((tok, wIdx) => {
                      if (/^\s+$/.test(tok)) return <span key={wIdx}>{tok}</span>;
                      const isAnchored =
                        phraseAnchor?.pIdx === pIdx && phraseAnchor?.wIdx === wIdx;
                      return (
                        <button
                          key={wIdx}
                          type="button"
                          onClick={() => handleWordClick(pIdx, wIdx, tokens, paragraph)}
                          className={`inline rounded px-0.5 -mx-0.5 transition-colors cursor-pointer text-left ${
                            isAnchored
                              ? 'bg-[#FF8A00] text-black font-semibold'
                              : 'hover:bg-[#FF8A00]/25 hover:text-[#FFC043]'
                          }`}
                        >
                          {tok}
                        </button>
                      );
                    })}
                  </p>
                  <button
                    type="button"
                    onClick={() => void playFromParagraph(pIdx)}
                    aria-label={`Ouvir trecho ${pIdx + 1}`}
                    title="Ouvir este trecho"
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-[#FF8A00] hover:bg-white/5 shrink-0 transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Suggested Expressions */}
        {activeLesson.vocabularyHighlights.length > 0 && (
          <div className="pt-5 border-t border-white/10 space-y-2.5">
            <p className="text-xs font-semibold text-zinc-400">
              Expressões em destaque neste texto (toque para consultar):
            </p>
            <div className="flex flex-wrap gap-2">
              {activeLesson.vocabularyHighlights.map((expr) => (
                <button
                  key={expr}
                  type="button"
                  onClick={() => {
                    const context =
                      activeLesson.paragraphs.find((p) =>
                        p.toLowerCase().includes(expr.toLowerCase())
                      ) || activeLesson.paragraphs[0];
                    void lookupSelection(expr, extractSentenceContext(context, expr));
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-white/10 bg-[#0B0B0B] text-xs font-semibold text-zinc-200 hover:border-[#FF8A00] hover:text-[#FFC043] transition-colors cursor-pointer"
                >
                  {expr}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Bottom Reading Footer CTAs */}
        <footer className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              void onUpdateLessonProgress(activeLesson.id, {
                readingCompleted: !activeLesson.readingCompleted,
              })
            }
            className={`min-h-[48px] px-5 py-2.5 rounded-xl text-sm font-bold border inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeLesson.readingCompleted
                ? 'border-[#DAAF37] bg-[#DAAF37]/15 text-[#DAAF37]'
                : 'border-[#FF8A00] bg-[#FF8A00] hover:bg-[#e67c00] text-black'
            }`}
          >
            <Check className="w-4 h-4" />
            {activeLesson.readingCompleted
              ? 'Leitura concluída'
              : `Concluir leitura (+${XP_CONFIG.READING_COMPLETED} XP)`}
          </button>

          <button
            type="button"
            onClick={() => onStartVoiceForLesson(activeLesson)}
            className="min-h-[48px] px-5 py-2.5 rounded-xl border border-white/15 bg-[#0B0B0B] hover:border-[#FF8A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4 text-[#FF8A00]" />
            Conversar sobre esta história
          </button>
        </footer>
      </article>

      {/* Contextual Word / Phrase Sheet */}
      {(selectedText || lookupLoading || explanation || lookupError) && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            setSelectedText(null);
            setExplanation(null);
            setLookupError(null);
          }}
        >
          <div
            className="w-full sm:max-w-lg bg-[#1A1A1D] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-white/20 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white tracking-tight">
                  {explanation?.term || selectedText}
                </h3>
                {explanation && (
                  <p className="text-xs text-zinc-400">
                    {explanation.partOfSpeech}
                    {explanation.pronunciation ? ` · ${explanation.pronunciation}` : ''}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleSpeakWord(explanation?.term || selectedText || '')}
                  disabled={wordAudioLoading}
                  aria-label="Ouvir pronúncia"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#0B0B0B] text-zinc-300 hover:text-[#FF8A00] cursor-pointer"
                >
                  {wordAudioLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedText(null);
                    setExplanation(null);
                    setLookupError(null);
                  }}
                  aria-label="Fechar"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {lookupLoading && (
              <div className="py-6 flex items-center justify-center gap-2 text-sm text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#FF8A00]" />
                Analisando significado no contexto da frase...
              </div>
            )}

            {lookupError && <p className="text-sm text-red-400">{lookupError}</p>}

            {explanation && !lookupLoading && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-400">
                    Tradução neste contexto
                  </div>
                  <div className="text-lg font-bold text-[#FFC043]">
                    {explanation.translation}
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {explanation.contextMeaning}
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-zinc-400">
                    Exemplo adicional
                  </div>
                  <p className="text-sm text-zinc-200 italic font-serif">
                    "{explanation.example}"
                  </p>
                </div>

                <div className="pt-1">
                  {existingMatchingCard ? (
                    <div className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#DAAF37]/15 border border-[#DAAF37]/50 text-[#DAAF37] text-sm font-bold flex items-center justify-center gap-2">
                      <Check className="w-4 h-4" />
                      Já está nas suas palavras guardadas
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAddExplanationToDeck()}
                      disabled={addingCard}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      {addingCard ? 'Guardando...' : 'Guardar esta palavra'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
