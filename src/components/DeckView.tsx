import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Edit3,
  Eye,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { synthesizeSpeech } from '../lib/api';
import {
  buildNewVocabCardPayload,
  formatDueDatePt,
  getCardStatusLabel,
  isCardDue,
  normalizeTerm,
  previewIntervals,
  scheduleVocabCard,
  type FsrsRatingKey,
} from '../lib/fsrs';
import { FLUUMI_QUOTES, XP_CONFIG } from '../lib/gamification';
import { FluumiBlob } from './FluumiBlob';
import type { TutorVoice, VocabCard } from '../types';

interface DeckViewProps {
  cards: VocabCard[];
  preferredVoice: TutorVoice;
  tutorSpeed?: number;
  cardXpToday: number;
  initialSubMode?: 'spaced' | 'general' | 'manage';
  onAddCard: (
    card: Omit<VocabCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<VocabCard>;
  onUpdateCardContent: (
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
  ) => Promise<void>;
  onReviewCard: (
    cardId: string,
    nextFsrs: ReturnType<typeof scheduleVocabCard>['nextFsrs'],
    reviewLog: ReturnType<typeof scheduleVocabCard>['reviewLog']
  ) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
}

type DeckMode = 'spaced' | 'general' | 'manage';
type ManageFilter = 'all' | 'due' | 'new' | 'learning' | 'hard' | 'mastered';

export function DeckView({
  cards,
  preferredVoice,
  tutorSpeed = 1,
  cardXpToday,
  initialSubMode = 'spaced',
  onAddCard,
  onUpdateCardContent,
  onReviewCard,
  onDeleteCard,
}: DeckViewProps) {
  const [mode, setMode] = useState<DeckMode>(initialSubMode);

  // Study states
  const [revealed, setRevealed] = useState(false);
  const [generalIndex, setGeneralIndex] = useState(0);
  const [generalOrderSeed, setGeneralOrderSeed] = useState(0);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);

  // Manage states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ManageFilter>('all');
  const [editingCard, setEditingCard] = useState<VocabCard | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Modal form fields
  const [formTerm, setFormTerm] = useState('');
  const [formTranslation, setFormTranslation] = useState('');
  const [formExample, setFormExample] = useState('');
  const [formPronunciation, setFormPronunciation] = useState('');
  const [formPartOfSpeech, setFormPartOfSpeech] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);

  const now = Date.now();

  const stats = useMemo(() => {
    const due = cards.filter((c) => isCardDue(c, now)).length;
    const learning = cards.filter((c) => c.fsrsState === 1 || c.fsrsState === 3).length;
    const mastered = cards.filter((c) => c.fsrsState === 2 && c.scheduledDays >= 14).length;
    return { total: cards.length, due, learning, mastered };
  }, [cards, now]);

  const dueQueue = useMemo(() => {
    return [...cards]
      .filter((c) => isCardDue(c, Date.now()))
      .sort((a, b) => a.dueAt - b.dueAt);
  }, [cards]);

  const generalDeck = useMemo(() => {
    const list = [...cards];
    if (generalOrderSeed > 0) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(((Math.sin(generalOrderSeed + i) + 1) / 2) * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    return list;
  }, [cards, generalOrderSeed]);

  const currentSpacedCard = dueQueue[0] || null;
  const currentGeneralCard =
    generalDeck.length > 0 ? generalDeck[generalIndex % generalDeck.length] : null;

  const activeStudyCard = mode === 'spaced' ? currentSpacedCard : currentGeneralCard;

  const intervals = useMemo(() => {
    if (!activeStudyCard) return null;
    return previewIntervals(activeStudyCard);
  }, [activeStudyCard]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (q) {
        const hit =
          c.term.toLowerCase().includes(q) ||
          c.translation.toLowerCase().includes(q) ||
          c.example.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (statusFilter === 'due') return isCardDue(c, now);
      if (statusFilter === 'new') return c.fsrsState === 0;
      if (statusFilter === 'learning') return c.fsrsState === 1 || c.fsrsState === 3;
      if (statusFilter === 'hard') return c.isHardFlag;
      if (statusFilter === 'mastered') return c.fsrsState === 2 && c.scheduledDays >= 14;
      return true;
    });
  }, [cards, searchQuery, statusFilter, now]);

  async function speakText(text: string) {
    setAudioLoading(true);
    try {
      const res = await synthesizeSpeech({ text, voice: preferredVoice, rate: tutorSpeed });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = 'en-US';
        window.speechSynthesis.speak(utt);
      }
    } finally {
      setAudioLoading(false);
    }
  }

  async function handleRate(card: VocabCard, ratingKey: FsrsRatingKey) {
    setSubmittingRating(true);
    try {
      const { nextFsrs, reviewLog } = scheduleVocabCard(card, ratingKey);
      await onReviewCard(card.id, nextFsrs, reviewLog);
      setRevealed(false);
      if (mode === 'general') {
        setGeneralIndex((i) => i + 1);
      }
    } finally {
      setSubmittingRating(false);
    }
  }

  function openAddModal() {
    setEditingCard(null);
    setFormTerm('');
    setFormTranslation('');
    setFormExample('');
    setFormPronunciation('');
    setFormPartOfSpeech('');
    setFormError(null);
    setShowAddModal(true);
  }

  function openEditModal(card: VocabCard) {
    setEditingCard(card);
    setFormTerm(card.term);
    setFormTranslation(card.translation);
    setFormExample(card.example);
    setFormPronunciation(card.pronunciation || '');
    setFormPartOfSpeech(card.partOfSpeech || '');
    setFormError(null);
    setShowAddModal(true);
  }

  const duplicateCandidate = useMemo(() => {
    const norm = normalizeTerm(formTerm);
    if (!norm) return null;
    return (
      cards.find((c) => c.normalizedTerm === norm && c.id !== editingCard?.id) || null
    );
  }, [formTerm, cards, editingCard]);

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!formTerm.trim() || !formTranslation.trim()) {
      setFormError('Informe a palavra/expressão em inglês e sua tradução.');
      return;
    }
    if (!editingCard && duplicateCandidate) {
      setFormError(
        `A expressão "${duplicateCandidate.term}" já está nas suas palavras guardadas. Edite a existente em vez de duplicar.`
      );
      return;
    }

    setFormSaving(true);
    setFormError(null);
    try {
      if (editingCard) {
        await onUpdateCardContent(editingCard.id, {
          term: formTerm.trim(),
          normalizedTerm: normalizeTerm(formTerm),
          translation: formTranslation.trim(),
          example: formExample.trim(),
          pronunciation: formPronunciation.trim(),
          partOfSpeech: formPartOfSpeech.trim(),
        });
      } else {
        const payload = buildNewVocabCardPayload({
          term: formTerm.trim(),
          translation: formTranslation.trim(),
          example: formExample.trim(),
          pronunciation: formPronunciation.trim() || undefined,
          partOfSpeech: formPartOfSpeech.trim() || undefined,
        });
        await onAddCard(payload);
      }
      setShowAddModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cartão.');
    } finally {
      setFormSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl tracking-tight text-ink">
            Suas palavras guardadas
          </h1>
          <p className="text-sm text-muted">
            O Fluumi te lembra de cada palavrinha na hora certa, com repetição espaçada · XP de revisão hoje:{' '}
            <span className="text-butterdeep font-bold tabular-nums">
              {cardXpToday}/{XP_CONFIG.CARD_DAILY_XP_CAP} XP hoje
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-4 py-2 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Adicionar palavra
        </button>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card border border-line rounded-2xl p-4">
          <div className="text-xs text-muted">Guardadas</div>
          <div className="text-2xl font-bold text-ink tabular-nums mt-1">{stats.total}</div>
        </div>
        <div className="bg-card border border-line rounded-2xl p-4">
          <div className="text-xs text-muted">Para revisitar</div>
          <div className="text-2xl font-bold tabular-nums text-accentdeep mt-1">
            {stats.due}
          </div>
        </div>
        <div className="bg-card border border-line rounded-2xl p-4">
          <div className="text-xs text-muted">Em aprendizado</div>
          <div className="text-2xl font-bold text-ink tabular-nums mt-1">{stats.learning}</div>
        </div>
        <div className="bg-card border border-line rounded-2xl p-4">
          <div className="text-xs text-muted">Bem lembradas</div>
          <div className="text-2xl font-bold tabular-nums text-butterdeep mt-1">
            {stats.mastered}
          </div>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-card border border-line rounded-xl max-w-lg">
        <button
          type="button"
          onClick={() => {
            setMode('spaced');
            setRevealed(false);
          }}
          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'spaced'
              ? 'bg-accent text-charcoal'
              : 'text-muted hover:text-ink'
          }`}
        >
          Revisão ({stats.due})
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('general');
            setRevealed(false);
          }}
          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'general'
              ? 'bg-accent text-charcoal'
              : 'text-muted hover:text-ink'
          }`}
        >
          Prática livre
        </button>
        <button
          type="button"
          onClick={() => setMode('manage')}
          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
            mode === 'manage'
              ? 'bg-accent text-charcoal'
              : 'text-muted hover:text-ink'
          }`}
        >
          Gerenciar
        </button>
      </div>

      {/* SPACED OR GENERAL PRACTICE */}
      {(mode === 'spaced' || mode === 'general') && (
        <div>
          {cards.length === 0 ? (
            <div className="bg-card border border-line rounded-3xl p-8 text-center space-y-3">
              <Layers className="w-8 h-8 text-accentdeep mx-auto" />
              <h2 className="text-base font-bold text-ink">Nenhuma palavrinha guardada ainda</h2>
              <p className="text-sm text-muted max-w-md mx-auto">
                Adicione palavras manualmente acima ou toque em expressões durante suas historinhas para começar a sua coleção.
              </p>
            </div>
          ) : mode === 'spaced' && !currentSpacedCard ? (
            <div className="bg-card border border-butterdeep/40 rounded-3xl p-8 text-center space-y-4">
              <span className="w-20 h-20 rounded-[24px] bg-accentsoft border border-line inline-flex items-end justify-center overflow-hidden mx-auto">
                <FluumiBlob variant="pink" mood="happy" className="w-16 h-16 translate-y-1.5" />
              </span>
              <div className="space-y-1">
                <h2 className="font-display text-3xl tracking-tight text-ink">
                  Tudo revisitado!
                </h2>
                <p className="text-sm text-ink/75 max-w-md mx-auto">
                  "{FLUUMI_QUOTES.deckDone[0]}"
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('general');
                  setRevealed(false);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Fazer prática livre
              </button>
            </div>
          ) : activeStudyCard ? (
            <div className="max-w-2xl space-y-4">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tabular-nums">
                  {mode === 'spaced'
                    ? `Revisão espaçada · ${dueQueue.length} ${dueQueue.length === 1 ? 'pendente' : 'pendentes'}`
                    : `Revisão geral · ${(generalIndex % generalDeck.length) + 1} de ${generalDeck.length}`}
                </span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 text-butterdeep font-bold tabular-nums">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    +{XP_CONFIG.CARD_REVIEW} XP/card
                  </span>
                  {mode === 'general' && (
                    <button
                      type="button"
                      onClick={() => {
                        setGeneralOrderSeed((s) => s + 1);
                        setGeneralIndex(0);
                        setRevealed(false);
                      }}
                      className="inline-flex items-center gap-1 text-accentdeep hover:underline font-semibold cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      Embaralhar
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-card border border-line rounded-3xl p-6 sm:p-8 space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-muted">
                      {getCardStatusLabel(activeStudyCard)}
                      {activeStudyCard.partOfSpeech ? ` · ${activeStudyCard.partOfSpeech}` : ''}
                    </div>
                    <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
                      {activeStudyCard.term}
                    </h2>
                    {activeStudyCard.pronunciation && (
                      <p className="text-sm text-muted ">
                        {activeStudyCard.pronunciation}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void speakText(activeStudyCard.term)}
                    disabled={audioLoading}
                    aria-label="Ouvir pronúncia"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-line bg-surface hover:border-accentdeep text-ink/75 hover:text-accentdeep cursor-pointer"
                  >
                    {audioLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {!revealed ? (
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="w-full min-h-[50px] px-5 py-3 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    Mostrar resposta
                  </button>
                ) : (
                  <div className="space-y-5 pt-4 border-t border-line">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-muted">
                        Significado em português
                      </div>
                      <div className="text-xl font-bold text-butterdeep">
                        {activeStudyCard.translation}
                      </div>
                      {activeStudyCard.contextMeaning && (
                        <p className="text-sm text-ink/75 leading-relaxed">
                          {activeStudyCard.contextMeaning}
                        </p>
                      )}
                    </div>

                    {activeStudyCard.example && (
                      <div className="p-3.5 rounded-2xl bg-surface border border-line space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted">
                            Exemplo em contexto
                          </span>
                          <button
                            type="button"
                            onClick={() => void speakText(activeStudyCard.example)}
                            className="text-xs text-accentdeep hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            Ouvir frase
                          </button>
                        </div>
                        <p className="text-sm italic text-ink">
                          "{activeStudyCard.example}"
                        </p>
                      </div>
                    )}

                    {activeStudyCard.sourceLessonTitle && (
                      <p className="text-xs text-muted flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-accentdeep" />
                        Origem: {activeStudyCard.sourceLessonTitle}
                      </p>
                    )}

                    {mode === 'general' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevealed(false);
                          setGeneralIndex((i) => i + 1);
                        }}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-line bg-surface hover:bg-ink/5 text-ink text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Próxima palavra (sem mexer no agendamento)
                      </button>
                    )}

                    {intervals && (
                      <div className="space-y-2">
                        <div className="text-xs text-muted">
                          {mode === 'general'
                            ? 'Ou avalie para atualizar o agendamento FSRS:'
                            : 'Como foi sua lembrança?'}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {(
                            [
                              {
                                key: 'again',
                                label: 'Errei',
                                style:
                                  'border-danger/40 bg-red-500/10 text-danger hover:bg-red-500/20',
                              },
                              {
                                key: 'hard',
                                label: 'Difícil',
                                style:
                                  'border-accentdeep/50 bg-accent/20 text-accentdeep hover:bg-accent/30',
                              },
                              {
                                key: 'good',
                                label: 'Bom',
                                style:
                                  'border-butterdeep/50 bg-butterchip text-butterdeep hover:bg-butterchip',
                              },
                              {
                                key: 'easy',
                                label: 'Fácil',
                                style:
                                  'border-mintdeep/40 bg-mint/30 text-mintdeep hover:bg-mint/50',
                              },
                            ] as const
                          ).map((btn) => (
                            <button
                              key={btn.key}
                              type="button"
                              disabled={submittingRating}
                              onClick={() => void handleRate(activeStudyCard, btn.key)}
                              className={`min-h-[54px] px-3 py-2 rounded-xl border text-center transition-colors disabled:opacity-60 cursor-pointer ${btn.style}`}
                            >
                              <div className="text-sm font-bold">{btn.label}</div>
                              <div className="text-[11px] opacity-85 tabular-nums">
                                {intervals[btn.key]}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* MANAGE DECK */}
      {mode === 'manage' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar palavra, tradução ou exemplo..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-line bg-card text-sm text-ink focus:outline-none focus:border-accentdeep"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'due', label: 'Vencidos' },
                { id: 'new', label: 'Novos' },
                { id: 'learning', label: 'Aprendendo' },
                { id: 'hard', label: 'Difíceis' },
                { id: 'mastered', label: 'Dominados' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  statusFilter === f.id
                    ? 'border-accentdeep bg-accent text-charcoal'
                    : 'border-line bg-card text-ink/75 hover:text-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredCards.length === 0 ? (
            <div className="bg-card border border-line rounded-3xl p-8 text-center text-sm text-muted">
              Nenhum cartão encontrado com esse filtro.
            </div>
          ) : (
            <div className="bg-card border border-line rounded-3xl divide-y divide-line overflow-hidden">
              {filteredCards.map((card) => (
                <div
                  key={card.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-ink">{card.term}</span>
                      <span aria-hidden="true" className="text-muted">·</span>
                      <span className="text-sm font-semibold text-butterdeep">
                        {card.translation}
                      </span>
                    </div>
                    {card.example && (
                      <p className="text-xs sm:text-sm text-muted italic truncate">
                        "{card.example}"
                      </p>
                    )}
                    <div className="text-xs text-muted tabular-nums">
                      {getCardStatusLabel(card)} · Próxima revisão: {formatDueDatePt(card.dueAt)} · {card.reps} revisões
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void speakText(card.term)}
                      aria-label={`Ouvir ${card.term}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-accentdeep hover:bg-ink/5 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(card)}
                      aria-label={`Editar ${card.term}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteCard(card.id)}
                      aria-label={`Excluir ${card.term}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-danger hover:bg-dangerbg/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT CARD MODAL */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/60  flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleSaveCard}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-card border-t sm:border border-line rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-lift"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl tracking-tight text-ink">
                {editingCard ? 'Editar palavra' : 'Nova palavra'}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Fechar"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-muted">
                  Palavra ou expressão em inglês *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={formTerm}
                  onChange={(e) => setFormTerm(e.target.value)}
                  placeholder="Ex.: figure out"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line bg-surface text-sm text-ink focus:outline-none focus:border-accentdeep"
                />
                {!editingCard && duplicateCandidate && (
                  <p className="text-xs text-butterdeep">
                    Atenção: "{duplicateCandidate.term}" já está nas suas palavras guardadas ({duplicateCandidate.translation}).
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-muted">
                  Tradução ou significado em português *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={formTranslation}
                  onChange={(e) => setFormTranslation(e.target.value)}
                  placeholder="Ex.: descobrir, resolver, entender"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line bg-surface text-sm text-ink focus:outline-none focus:border-accentdeep"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-muted">
                  Exemplo contextualizado (em inglês)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={formExample}
                  onChange={(e) => setFormExample(e.target.value)}
                  placeholder="Ex.: It took me a while to figure out how the system works."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line bg-surface text-sm text-ink focus:outline-none focus:border-accentdeep"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-muted">
                    Pronúncia (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={formPronunciation}
                    onChange={(e) => setFormPronunciation(e.target.value)}
                    placeholder="Ex.: /ˈfɪɡjər aʊt/"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line bg-surface text-sm text-ink focus:outline-none focus:border-accentdeep"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-muted">
                    Classe (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={formPartOfSpeech}
                    onChange={(e) => setFormPartOfSpeech(e.target.value)}
                    placeholder="Ex.: Phrasal verb"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line bg-surface text-sm text-ink focus:outline-none focus:border-accentdeep"
                  />
                </div>
              </div>
            </div>

            {formError && <p className="text-sm text-danger">{formError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-line text-sm font-semibold text-ink/75 hover:bg-ink/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={formSaving}
                className="min-h-[44px] px-5 py-2 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {formSaving ? 'Salvando...' : editingCard ? 'Salvar alterações' : 'Guardar palavra'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
