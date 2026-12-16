import { useState } from 'react';
import { Award, BookOpen, Flame, Layers, Mic, Swords, Trophy } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { CUIUDO_MEDIA } from '../lib/gamification';

interface LoginScreenProps {
  isDark?: boolean;
  onToggleTheme?: () => void;
}

const HIGHLIGHTS = [
  { icon: Flame, text: 'Streak diário e treino consistente sem enrolação' },
  { icon: Trophy, text: 'XP, 7 níveis de evolução e Ranking dos Cuiudos' },
  { icon: Swords, text: 'Grupos privados para mogar seus amigos' },
  { icon: BookOpen, text: 'Leituras com IA + tradução contextual e narração' },
  { icon: Layers, text: 'Deck único inteligente com repetição espaçada FSRS' },
  { icon: Mic, text: 'Conversação por voz em tempo real com Professor Cuiudo' },
];

export function LoginScreen(_props: LoginScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Login cancelado. Clique novamente quando estiver pronto.');
      } else {
        setError('Não foi possível entrar com o Google. Verifique se pop-ups estão permitidos.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src={CUIUDO_MEDIA.avatarBust}
            alt="Professor Cuiudo"
            className="w-8 h-8 rounded-lg object-cover border border-[#FF8A00]/60"
          />
          <span className="font-display text-2xl tracking-wider text-white">
            ENGLISH<span className="text-[#FF8A00]">4</span>CUIUDO
          </span>
        </div>
        <span className="text-xs font-semibold text-zinc-400 hidden sm:inline">
          Arena de Treinamento em Inglês
        </span>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 lg:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Copy & CTA */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#FF8A00]">
              <Award className="w-4 h-4 text-[#DAAF37]" />
              Com o Professor Cuiudo
            </div>

            <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl leading-[0.95] tracking-wide text-white">
              ENGLISH <span className="text-[#FF8A00]">4</span> CUIUDO
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 max-w-xl leading-relaxed">
              Aprenda inglês de verdade, evolua do nível{' '}
              <span className="text-white font-semibold">Recruta</span> até{' '}
              <span className="text-[#DAAF37] font-semibold">Cuiudo Lendário</span> e mogue
              seus concorrentes no ranking.
            </p>

            <div className="pt-1 space-y-3 max-w-sm">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-[#FF8A00] hover:bg-[#e67c00] text-black font-bold text-sm sm:text-base flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {loading ? 'Entrando na arena...' : 'Entrar com Google'}
              </button>

              {error && (
                <p className="text-sm text-red-400" role="alert">
                  {error}
                </p>
              )}

              <p className="text-xs text-zinc-500">
                "Fala, cuiudinho. Menos desculpa, mais inglês." — Professor Cuiudo
              </p>
            </div>

            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.text} className="flex items-start gap-2.5 text-xs text-zinc-300">
                    <Icon className="w-4 h-4 text-[#FF8A00] shrink-0 mt-0.5" />
                    <span>{item.text}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Professor Cuiudo Hero Visual */}
          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden bg-[#1A1A1D] border border-white/10">
              <img
                src={CUIUDO_MEDIA.hero}
                alt="Professor Cuiudo"
                className="w-full h-[360px] sm:h-[460px] object-cover object-top"
              />
              <div className="p-5 sm:p-6 bg-[#1A1A1D] border-t border-white/10 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#FFC043]">
                    Mestre da Jornada
                  </div>
                  <div className="text-base font-bold text-white mt-0.5">
                    Professor Cuiudo
                  </div>
                </div>
                <span className="text-xs font-semibold text-zinc-400 text-right">
                  Leitura · Deck FSRS · Voz ao vivo
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
