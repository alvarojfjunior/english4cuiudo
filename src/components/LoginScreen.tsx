import { useEffect, useState } from 'react';
import { BookOpen, Flame, Heart, Layers, Mic, Trophy, Users } from 'lucide-react';
import { getGoogleSignInErrorMessage, signInWithGoogle } from '../lib/firebase';
import { FluumiBlob, FluumiWordmark } from './FluumiBlob';

interface LoginScreenProps {
  isDark?: boolean;
  onToggleTheme?: () => void;
  initialError?: string | null;
}

const HIGHLIGHTS = [
  { icon: BookOpen, text: 'Historinhas curtinhas, feitas para o seu nível e os seus interesses' },
  { icon: Layers, text: 'Palavrinhas guardadas — o Fluumi te ajuda a lembrá-las na hora certa' },
  { icon: Mic, text: 'Conversas ao vivo com o Fluumi, sem pressa e sem vergonha de errar' },
  { icon: Flame, text: 'Um pouquinho por dia: seu ritmo vira hábito, dia após dia' },
  { icon: Users, text: 'Grupinhos para aprender junto de quem você gosta' },
  { icon: Trophy, text: 'Medalhas gentis para celebrar cada passinho seu' },
];

export function LoginScreen({ initialError }: LoginScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  async function handleLogin() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Erro no login com Google:', err);
      setError(getGoogleSignInErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-accentsoft border border-line inline-flex items-center justify-center shrink-0">
            <FluumiBlob variant="pink" className="h-[72%] w-[72%]" />
          </span>
          <FluumiWordmark className="text-3xl text-ink" />
        </div>
        <span className="text-xs font-bold text-ink border border-line bg-card rounded-full px-4 py-2 hidden sm:inline-flex items-center gap-1.5">
          <Heart className="w-3.5 h-3.5 text-accentdeep fill-accentdeep" />
          Um amigo para o seu inglês
        </span>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 lg:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left copy & CTA */}
          <div className="min-w-0 lg:col-span-6 space-y-7">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.14em] bg-accent text-charcoal border border-line rounded-full px-4 py-2">
              Historinhas · Palavras · Conversas
            </div>

            <h1 className="font-display font-black text-[2.65rem] leading-[0.98] text-ink sm:text-6xl lg:text-7xl lg:leading-[0.95]">
              Inglês sem pressa, conversando com o{' '}
              <span className="text-accentdeep">Fluumi</span>.
            </h1>

            <p className="text-base sm:text-lg text-ink/75 max-w-xl leading-relaxed">
              Eu sou o <span className="text-ink font-bold">Fluumi</span> — um blob pequeno com um
              grande plano: te acompanhar com historinhas curtinhas, palavrinhas guardadas com
              carinho e conversas ao vivo,{' '}
              <span className="text-ink font-semibold">sempre no seu ritmo</span>.
            </p>

            <div className="pt-1 space-y-3 max-w-sm">
              <button
                type="button"
                onClick={handleLogin}
                disabled={loading}
                className="w-full min-h-[56px] px-6 py-3.5 rounded-full bg-card border border-line text-ink font-bold text-sm sm:text-base flex items-center justify-center gap-3 transition-transform hover:-translate-y-0.5 disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {loading ? 'Chegando aí…' : 'Continuar com Google'}
              </button>

              {error && (
                <p className="text-sm text-danger font-medium" role="alert">
                  {error}
                </p>
              )}

              <p className="text-sm font-medium text-muted italic">
                “Um passinho de cada vez.” — Fluumi
              </p>
            </div>

            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.text} className="flex items-start gap-2.5 text-xs text-ink/75">
                    <span className="w-6 h-6 rounded-full bg-accentsoft border border-line inline-flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5 text-charcoal" />
                    </span>
                    <span className="pt-1">{item.text}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right visual: Fluumi and friends, “here when you need us” */}
          <div className="min-w-0 lg:col-span-6">
            <div className="relative overflow-hidden rounded-[32px] border border-line bg-accentsoft p-6 shadow-soft sm:p-8">
              <span aria-hidden="true" className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-lavender/50" />
              <span aria-hidden="true" className="absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-butterchip" />
              <span aria-hidden="true" className="absolute right-6 top-6 h-3 w-3 rounded-full bg-accent" />
              <span aria-hidden="true" className="absolute left-6 top-10 h-2.5 w-2.5 rounded-full bg-mint" />
              <div className="flex items-end justify-center pb-2 pt-4 sm:pt-6">
                <FluumiBlob variant="olive" className="w-28 shrink-0 sm:w-48" />
                <FluumiBlob variant="blue" className="-ml-6 w-24 shrink-0 sm:-ml-10 sm:w-36" />
                <FluumiBlob
                  variant="pink"
                  mood="happy"
                  className="relative z-10 -ml-8 mb-0 w-16 shrink-0 sm:-ml-14 sm:w-24"
                />
              </div>

              <div className="text-center space-y-3 pt-4 pb-2">
                <h2 className="font-display font-black text-4xl sm:text-5xl leading-[1.02] text-ink">
                  Estou aqui quando você precisar
                </h2>
                <p className="text-sm sm:text-base text-ink/75 max-w-sm mx-auto leading-relaxed">
                  De manhã, na pausa do almoço ou na volta para casa — é só chamar. Sem prova, sem
                  nota, sem pressa.
                </p>
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loading}
                  className="mt-2 min-h-[48px] px-8 py-2.5 rounded-full bg-accent border border-line text-charcoal text-sm font-black inline-flex items-center justify-center gap-2 transition-transform hover:-translate-y-0.5 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Chegando aí…' : 'Vem conversar comigo'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
