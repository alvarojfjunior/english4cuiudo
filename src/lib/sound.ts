export type SoundEventType =
  | 'xp'
  | 'mission'
  | 'streak'
  | 'levelUp'
  | 'achievement'
  | 'passed'
  | 'firstPlace'
  | 'challenge';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private hasUserGesture = false;
  private enabled = true;
  private volume = 0.6;
  private suppressedForCall = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        this.hasUserGesture = true;
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  configure(opts: { enabled?: boolean; volume?: number }) {
    if (opts.enabled !== undefined) this.enabled = opts.enabled;
    if (opts.volume !== undefined) {
      this.volume = Math.max(0, Math.min(1, opts.volume));
    }
  }

  setCallActive(active: boolean) {
    this.suppressedForCall = active;
  }

  private getContext(): AudioContext | null {
    if (!this.hasUserGesture || !this.enabled || this.suppressedForCall || this.volume <= 0.01) {
      return null;
    }
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainScale = 0.22
  ) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    const peak = Math.max(0.001, this.volume * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(event: SoundEventType) {
    const ctx = this.getContext();
    if (!ctx) return;

    switch (event) {
      case 'xp':
        this.playTone(ctx, 587.33, 0, 0.09, 'triangle', 0.16);
        this.playTone(ctx, 880, 0.06, 0.13, 'triangle', 0.18);
        break;
      case 'mission':
        this.playTone(ctx, 523.25, 0, 0.1, 'triangle', 0.18);
        this.playTone(ctx, 659.25, 0.07, 0.1, 'triangle', 0.18);
        this.playTone(ctx, 783.99, 0.14, 0.18, 'triangle', 0.22);
        break;
      case 'streak':
        this.playTone(ctx, 440, 0, 0.09, 'sine', 0.18);
        this.playTone(ctx, 554.37, 0.06, 0.09, 'triangle', 0.18);
        this.playTone(ctx, 659.25, 0.12, 0.12, 'triangle', 0.2);
        this.playTone(ctx, 880, 0.18, 0.22, 'triangle', 0.22);
        break;
      case 'levelUp':
        this.playTone(ctx, 392, 0, 0.11, 'sawtooth', 0.12);
        this.playTone(ctx, 523.25, 0.09, 0.11, 'triangle', 0.2);
        this.playTone(ctx, 659.25, 0.18, 0.12, 'triangle', 0.22);
        this.playTone(ctx, 783.99, 0.27, 0.16, 'triangle', 0.22);
        this.playTone(ctx, 1046.5, 0.37, 0.32, 'triangle', 0.25);
        break;
      case 'achievement':
        this.playTone(ctx, 659.25, 0, 0.12, 'sine', 0.18);
        this.playTone(ctx, 830.61, 0.08, 0.14, 'triangle', 0.2);
        this.playTone(ctx, 987.77, 0.16, 0.24, 'triangle', 0.22);
        break;
      case 'passed':
        this.playTone(ctx, 196, 0, 0.1, 'sawtooth', 0.14);
        this.playTone(ctx, 392, 0.05, 0.12, 'triangle', 0.22);
        this.playTone(ctx, 587.33, 0.12, 0.18, 'triangle', 0.24);
        this.playTone(ctx, 783.99, 0.2, 0.26, 'triangle', 0.24);
        break;
      case 'firstPlace':
        this.playTone(ctx, 523.25, 0, 0.12, 'triangle', 0.2);
        this.playTone(ctx, 659.25, 0.1, 0.12, 'triangle', 0.2);
        this.playTone(ctx, 783.99, 0.2, 0.14, 'triangle', 0.22);
        this.playTone(ctx, 1046.5, 0.32, 0.35, 'triangle', 0.26);
        break;
      case 'challenge':
        this.playTone(ctx, 493.88, 0, 0.1, 'triangle', 0.18);
        this.playTone(ctx, 659.25, 0.08, 0.12, 'triangle', 0.2);
        this.playTone(ctx, 987.77, 0.16, 0.26, 'triangle', 0.24);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
