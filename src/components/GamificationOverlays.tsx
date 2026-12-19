import { Award, Bell, CheckCheck, Flame, TrendingUp, Trophy, X, Zap } from 'lucide-react';
import { STREAK_MILESTONES } from '../lib/gamification';
import { FluumiBlob } from './FluumiBlob';
import type { AppNotification, XpRewardToast } from '../types';

interface XpToastBannerProps {
  toast: XpRewardToast | null;
  onDismiss: () => void;
}

export function XpToastBanner({ toast, onDismiss }: XpToastBannerProps) {
  if (!toast || toast.amount <= 0) return null;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed top-16 right-4 z-50 max-w-xs sm:max-w-sm pointer-events-auto animate-xp-toast"
    >
      <div className="bg-card border border-accentdeep/60 rounded-2xl px-4 py-3 shadow-lift flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent/20 text-accentdeep flex items-center justify-center shrink-0">
          <Zap className="w-4 h-4 fill-current" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-butterdeep tabular-nums">
            +{toast.amount} XP
          </div>
          <div className="text-xs text-ink/75 truncate">{toast.reason}</div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="text-muted hover:text-ink p-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

interface CelebrationModalProps {
  toast: XpRewardToast | null;
  onClose: () => void;
  onOpenRanking?: () => void;
  onOpenAchievements?: () => void;
}

export function CelebrationModal({
  toast,
  onClose,
  onOpenRanking,
  onOpenAchievements,
}: CelebrationModalProps) {
  if (!toast) return null;

  const hasLevelUp = Boolean(toast.leveledUpTo);
  const hasPassed = Boolean(toast.passedNames && toast.passedNames.length > 0);
  const hasMilestoneStreak =
    toast.streakUpdatedTo !== undefined &&
    (STREAK_MILESTONES as readonly number[]).includes(toast.streakUpdatedTo);
  const hasAchievement = Boolean(
    toast.unlockedAchievements && toast.unlockedAchievements.length > 0
  );

  if (!hasLevelUp && !hasPassed && !hasMilestoneStreak && !hasAchievement) {
    return null;
  }

  // Priority: new stage > passed ahead > streak milestone > achievement
  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/60  flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-card border border-butterdeep/50 rounded-3xl p-6 sm:p-8 text-center space-y-5 shadow-lift animate-badge-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {hasLevelUp && toast.leveledUpTo ? (
          <>
            <h2 className="font-display text-4xl sm:text-5xl text-ink tracking-tight">
              Olha você crescendo!
            </h2>
            <div className="relative mx-auto w-36 h-36 rounded-[28px] overflow-hidden border border-line bg-accentsoft shadow-soft flex items-end justify-center">
              <FluumiBlob variant="pink" mood="happy" className="w-32 translate-y-2" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-butterchip border border-butterdeep/40 text-butterdeep text-xs font-semibold uppercase tracking-wider">
                Etapa {toast.leveledUpTo.level}
              </div>
              <div className="font-display text-3xl text-butterdeep tracking-tight">
                {toast.leveledUpTo.title}
              </div>
              <p className="text-sm text-ink/75 leading-relaxed pt-1">
                {toast.leveledUpTo.message}
              </p>
            </div>
          </>
        ) : hasPassed && toast.passedNames ? (
          <>
            <h2 className="font-display text-4xl sm:text-5xl text-accentdeep tracking-tight">
              Você passou à frente!
            </h2>
            <div className="relative mx-auto w-32 h-32 rounded-[28px] overflow-hidden border border-line bg-inset flex items-end justify-center">
              <FluumiBlob variant="olive" mood="happy" className="w-28 translate-y-2" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-butterdeep">
                <TrendingUp className="w-4 h-4" />
                Ultrapassagem no ranking
              </div>
              <p className="text-base font-semibold text-ink">
                Você acabou de passar{' '}
                <span className="text-accentdeep">{toast.passedNames.join(', ')}</span> no
                ranking da comunidade!
              </p>
              <p className="text-xs text-muted italic">
                Um passinho de cada vez — o Fluumi está orgulhoso de você.
              </p>
            </div>
          </>
        ) : hasMilestoneStreak && toast.streakUpdatedTo ? (
          <>
            <h2 className="font-display text-4xl text-accentdeep tracking-tight">
              Sequência linda!
            </h2>
            <div className="mx-auto w-24 h-24 rounded-3xl bg-accent/20 border border-accentdeep/50 flex items-center justify-center text-accentdeep">
              <Flame className="w-12 h-12 fill-current" />
            </div>
            <div className="space-y-1">
              <div className="font-display text-4xl text-ink tabular-nums">
                {toast.streakUpdatedTo} DIAS SEGUIDOS
              </div>
              <p className="text-sm text-ink/75">
                Mais um marco no seu ritmo, do seu jeitinho. O Fluumi comemora com você!
              </p>
            </div>
          </>
        ) : (
          <>
            <h2 className="font-display text-3xl text-butterdeep tracking-tight">
              Medalha nova!
            </h2>
            <div className="mx-auto w-24 h-24 rounded-3xl bg-butterchip border border-butterdeep/50 flex items-center justify-center text-butterdeep">
              <Award className="w-12 h-12" />
            </div>
            <div className="space-y-2">
              {toast.unlockedAchievements?.map((ach) => (
                <div
                  key={ach.id}
                  className="px-4 py-2.5 rounded-xl bg-surface border border-butterdeep/40 flex items-center justify-between gap-3"
                >
                  <span className="text-sm font-semibold text-ink">{ach.name}</span>
                  <span className="text-xs font-bold text-butterdeep tabular-nums">
                    +{ach.xp} XP
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="pt-2 flex flex-col sm:flex-row gap-2">
          {hasPassed && onOpenRanking && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRanking();
              }}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-line hover:bg-ink/5 text-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-butterdeep" />
              Ver comunidade
            </button>
          )}
          {hasAchievement && !hasLevelUp && !hasPassed && onOpenAchievements && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAchievements();
              }}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-line hover:bg-ink/5 text-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Award className="w-4 h-4 text-butterdeep" />
              Ver Medalhas
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] px-5 py-2.5 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold transition-colors cursor-pointer"
          >
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export function NotificationsDrawer({
  open,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: NotificationsDrawerProps) {
  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-charcoal/55  flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-card border-l border-line h-full flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-accentdeep" />
            <h2 className="font-display text-2xl tracking-tight text-ink">
              NOTIFICAÇÕES
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="min-h-[36px] px-3 py-1 rounded-lg border border-line text-xs font-medium text-ink/75 hover:text-ink hover:bg-ink/5 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Marcar lidas
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar notificações"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <span className="w-16 h-16 rounded-[20px] bg-accentsoft border border-line inline-flex items-end justify-center overflow-hidden mx-auto">
                <FluumiBlob variant="pink" mood="calm" className="w-14 h-14 translate-y-1" />
              </span>
              <p className="text-sm font-semibold text-ink">Tudo calmo por aqui</p>
              <p className="text-xs text-muted max-w-xs mx-auto">
                Quando você crescer de etapa, ganhar medalhas ou passar alguém no ranking, os avisos aparecem aqui.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.read) onMarkRead(n.id);
                }}
                className={`w-full text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                  n.read
                    ? 'bg-inset/70 border-line text-muted'
                    : 'bg-card border-accentdeep/40 text-ink'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{n.title}</span>
                  {!n.read && (
                    <span className="w-2 h-2 rounded-full bg-accent shrink-0 mt-1.5" />
                  )}
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">{n.message}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
