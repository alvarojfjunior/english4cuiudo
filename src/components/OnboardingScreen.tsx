import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Gauge, Loader2, Plus, Volume2 } from 'lucide-react';
import { playTutorSample } from '../lib/api';
import { FluumiBlob, FluumiWordmark } from './FluumiBlob';
import {
  clampTutorSpeed,
  LEVEL_TUTOR_PRESETS,
  TUTOR_SPEED_MAX,
  TUTOR_SPEED_MIN,
  tutorSpeedLabel,
} from '../lib/tutorVoice';
import {
  LEVEL_LABELS,
  PRESET_INTERESTS,
  PRESET_OBJECTIVES,
  TUTOR_VOICES,
  type TutorVoice,
  type UserLevelChoice,
} from '../types';

interface OnboardingScreenProps {
  userName: string;
  onComplete: (data: {
    nickname: string;
    level: UserLevelChoice;
    interests: string[];
    objectives: string[];
    customObjective?: string;
    preferredVoice: TutorVoice;
    tutorSpeed?: number;
  }) => Promise<void>;
}

const LEVEL_ORDER: UserLevelChoice[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'unknown'];

export function OnboardingScreen({ userName, onComplete }: OnboardingScreenProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [nickname, setNickname] = useState(userName.split(' ')[0] || 'Você');
  const [level, setLevel] = useState<UserLevelChoice>('unknown');
  const [interests, setInterests] = useState<string[]>([
    'Tecnologia e inteligência artificial',
    'Relacionamentos e vida cotidiana',
  ]);
  const [customInterest, setCustomInterest] = useState('');
  const [objectives, setObjectives] = useState<string[]>(['Conversação no dia a dia']);
  const [customObjective, setCustomObjective] = useState('');
  const [preferredVoice] = useState<TutorVoice>('longanlufeng');
  const [tutorSpeed, setTutorSpeed] = useState<number>(LEVEL_TUTOR_PRESETS.unknown.speechRate);
  const [speedTouched, setSpeedTouched] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Speed defaults follow the chosen level until the student picks their own.
  useEffect(() => {
    if (!speedTouched) setTutorSpeed(LEVEL_TUTOR_PRESETS[level].speechRate);
  }, [level, speedTouched]);

  async function handlePlaySample() {
    setSampleLoading(true);
    try {
      await playTutorSample('Hi! Ready to practice English with me?', preferredVoice, tutorSpeed);
    } finally {
      setSampleLoading(false);
    }
  }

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

  async function handleFinish() {
    setSaving(true);
    setError(null);
    try {
      await onComplete({
        nickname: nickname.trim().slice(0, 60) || userName.split(' ')[0] || 'Você',
        level,
        interests: interests.length > 0 ? interests : ['Cultura e história'],
        objectives: objectives.length > 0 ? objectives : ['Conversação no dia a dia'],
        customObjective: customObjective.trim() || undefined,
        preferredVoice,
        tutorSpeed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar suas preferências.');
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white py-8 px-4 sm:px-6 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl bg-[#1A1A1D] border border-white/10 rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <FluumiWordmark className="text-2xl text-white" />
          <span className="tabular-nums font-semibold">Etapa {step} de 3</span>
        </div>

        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#FF8A00] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        {step === 1 && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <span className="w-20 h-20 rounded-[22px] bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden shrink-0">
                <FluumiBlob variant="pink" className="w-16 h-16 translate-y-1.5" />
              </span>
              <div className="space-y-1">
                <h1 className="font-display text-3xl text-white">
                  Oi! Eu sou o Fluumi.
                </h1>
                <p className="text-sm text-zinc-300">
                  Vou te acompanhar com historinhas, palavras e conversas — sempre no seu ritmo, do
                  primeiro passinho até falar com naturalidade.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-400">
                Como o Fluumi pode te chamar?
              </label>
              <input
                type="text"
                maxLength={60}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Seu apelido para a comunidade"
                className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-[#0B0B0B] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF8A00]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-400">
                Qual é o seu nível atual de inglês?{' '}
                <span className="font-normal text-zinc-500">
                  Na dúvida, escolha “Não sei” — calibro a conversa com você.
                </span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {LEVEL_ORDER.map((lvlKey) => {
                  const info = LEVEL_LABELS[lvlKey];
                  const selected = level === lvlKey;
                  return (
                    <button
                      key={lvlKey}
                      type="button"
                      onClick={() => setLevel(lvlKey)}
                      className={`min-h-[56px] text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        lvlKey === 'unknown' ? 'sm:col-span-2' : ''
                      } ${
                        selected
                          ? 'border-[#FF8A00] bg-[#FF8A00]/12'
                          : 'border-white/10 bg-[#0B0B0B] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">
                          {lvlKey === 'unknown' ? info.title : `${info.code} — ${info.title}`}
                        </span>
                        {selected && <Check className="w-4 h-4 text-[#FF8A00] shrink-0" />}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">{info.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-3xl text-white">
                O que você gosta de ler e conversar?
              </h1>
              <p className="text-sm text-zinc-400">
                Aprender com temas que você gosta deixa tudo mais leve — e rende ótimas conversas.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {[...PRESET_INTERESTS, ...interests.filter((i) => !(PRESET_INTERESTS as readonly string[]).includes(i))].map(
                (item) => {
                  const selected = interests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleInterest(item)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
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

            <div className="flex gap-2">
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
                placeholder="Adicionar outro assunto (ex.: Viagens de trem, Fotografia)"
                maxLength={60}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
              />
              <button
                type="button"
                onClick={addCustomInterest}
                className="min-h-[44px] px-4 rounded-xl border border-white/10 bg-[#0B0B0B] hover:bg-white/5 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#FF8A00]" />
                Incluir
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="font-display text-3xl text-white">
                Objetivos e ritmo da voz
              </h1>
              <p className="text-sm text-zinc-400">
                Defina sua meta e escolha a velocidade da voz do Fluumi nas conversas e narrações.
                Você pode mudar quando quiser, inclusive durante a conversa.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_OBJECTIVES.map((obj) => {
                const selected = objectives.includes(obj);
                return (
                  <button
                    key={obj}
                    type="button"
                    onClick={() => toggleObjective(obj)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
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

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-400">
                Objetivo específico (opcional)
              </label>
              <input
                type="text"
                value={customObjective}
                onChange={(e) => setCustomObjective(e.target.value)}
                placeholder="Ex.: Passar em entrevistas técnicas em inglês"
                maxLength={300}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#0B0B0B] text-sm text-white focus:outline-none focus:border-[#FF8A00]"
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="onboarding-speed"
                  className="text-xs font-semibold text-zinc-400 inline-flex items-center gap-1.5"
                >
                  <Gauge className="w-4 h-4 text-[#FF8A00]" />
                  Velocidade da voz do Fluumi — {tutorSpeed.toFixed(2)}x · {tutorSpeedLabel(tutorSpeed)}
                </label>
                <button
                  type="button"
                  onClick={() => void handlePlaySample()}
                  disabled={sampleLoading}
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
                id="onboarding-speed"
                type="range"
                min={TUTOR_SPEED_MIN}
                max={TUTOR_SPEED_MAX}
                step={0.05}
                value={tutorSpeed}
                onChange={(e) => {
                  setSpeedTouched(true);
                  setTutorSpeed(clampTutorSpeed(Number(e.target.value)));
                }}
                className="w-full accent-[#FF8A00] cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5">
                {[0.7, 0.85, 1.0, 1.15].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setSpeedTouched(true);
                      setTutorSpeed(preset);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      Math.abs(tutorSpeed - preset) < 0.001
                        ? 'border-[#FF8A00] bg-[#FF8A00] text-black'
                        : 'border-white/10 bg-[#0B0B0B] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {preset.toFixed(2)}x · {tutorSpeedLabel(preset)}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500">
                A voz é {TUTOR_VOICES[0].label}. O padrão segue seu nível e pode ser ajustado
                durante as conversas.
              </p>
            </div>
          </div>
        )}

        {error && (
          <p className="text-sm text-red-400" role="alert">
            {error}
          </p>
        )}

        <div className="pt-2 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-white/10 text-sm font-semibold inline-flex items-center gap-2 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="min-h-[46px] px-6 py-2 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              Continuar
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              disabled={saving}
              className="min-h-[46px] px-6 py-2 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Começar com o Fluumi'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
