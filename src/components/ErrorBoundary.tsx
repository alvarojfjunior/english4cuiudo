import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Erro inesperado na interface.' };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Algo não saiu como esperado. Recarregue a página para continuar — o Fluumi te espera aqui.';
      if (
        this.state.message.includes('PERMISSION_DENIED') ||
        this.state.message.includes('Missing or insufficient permissions')
      ) {
        friendly =
          'Não foi possível validar sua permissão de acesso aos dados. Tente entrar novamente com sua conta Google.';
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0B0B] text-white px-4">
          <div className="max-w-md w-full bg-[#1A1A1D] border border-white/10 rounded-3xl p-6 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl tracking-wide text-white">
                Ops, algo saiu do trilho
              </h1>
              <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF8A00] hover:bg-[#e67c00] text-black text-sm font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
