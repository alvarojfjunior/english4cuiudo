export type FluumiVariant = 'pink' | 'olive' | 'blue' | 'forest' | 'cream';

// Cores remapeadas para a paleta rosa (os nomes de variante/IDs são
// preservados para não migrar dados): olive→menta, blue→lavanda,
// forest→manteiga, cream→creme.
const VARIANT_COLORS: Record<FluumiVariant, string> = {
  pink: '#FF6EB4',
  olive: '#CDEEC6',
  blue: '#CBB8FF',
  forest: '#FFE4BA',
  cream: '#FFF7EF',
};

interface FluumiBlobProps {
  variant?: FluumiVariant;
  mood?: 'open' | 'happy' | 'calm';
  className?: string;
}

/** Flat blob character in the Fluumi style: a soft dome with two curious eyes. */
export function FluumiBlob({ variant = 'pink', mood = 'open', className = '' }: FluumiBlobProps) {
  const fill = VARIANT_COLORS[variant];
  const stroke = variant === 'cream' ? '#2B1F24' : 'none';
  return (
    <svg viewBox="0 0 200 170" className={className} role="img" aria-label="Fluumi" focusable="false">
      <path
        d="M14 166 C14 78 52 22 100 22 C148 22 186 78 186 166 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={variant === 'cream' ? 3 : 0}
      />
      {mood === 'happy' ? (
        <>
          <path d="M62 92 Q74 80 86 92" fill="none" stroke="#2B1F24" strokeWidth="7" strokeLinecap="round" />
          <path d="M114 92 Q126 80 138 92" fill="none" stroke="#2B1F24" strokeWidth="7" strokeLinecap="round" />
          <path d="M84 118 Q100 132 116 118" fill="none" stroke="#2B1F24" strokeWidth="7" strokeLinecap="round" />
        </>
      ) : mood === 'calm' ? (
        <>
          <path d="M62 96 Q74 104 86 96" fill="none" stroke="#2B1F24" strokeWidth="7" strokeLinecap="round" />
          <path d="M114 96 Q126 104 138 96" fill="none" stroke="#2B1F24" strokeWidth="7" strokeLinecap="round" />
          <path d="M88 120 Q100 128 112 120" fill="none" stroke="#2B1F24" strokeWidth="6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="72" cy="88" rx="17" ry="20" fill="#FFFFFF" />
          <ellipse cx="128" cy="88" rx="17" ry="20" fill="#FFFFFF" />
          <circle cx="76" cy="82" r="8" fill="#2B1F24" />
          <circle cx="132" cy="82" r="8" fill="#2B1F24" />
          <circle cx="79" cy="79" r="2.6" fill="#FFFFFF" />
          <circle cx="135" cy="79" r="2.6" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}

export function FluumiWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-black lowercase tracking-[-0.045em] ${className}`}>
      fluumi
      <span
        aria-hidden="true"
        className="mb-[0.02em] ml-[0.04em] inline-block h-[0.17em] w-[0.17em] rounded-full bg-accent"
      />
    </span>
  );
}

function variantForAvatarId(avatarId?: string): FluumiVariant {
  switch (avatarId) {
    case 'fluumi_olive':
    case 'cuiudo_hero':
      return 'olive';
    case 'fluumi_blue':
    case 'cuiudo_point':
      return 'blue';
    case 'fluumi_forest':
    case 'cuiudo_crown':
      return 'forest';
    case 'fluumi_cream':
    case 'cuiudo_headset':
      return 'cream';
    default:
      // 'fluumi_pink', legacy 'cuiudo_bust' and anything unknown.
      return 'pink';
  }
}

interface UserAvatarProps {
  avatarId?: string;
  photoURL?: string;
  className?: string;
  blobClassName?: string;
}

/** Renders the Google photo when chosen, otherwise the matching Fluumi blob. */
export function UserAvatar({ avatarId, photoURL, className = '', blobClassName = '' }: UserAvatarProps) {
  if (avatarId === 'google' && photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        referrerPolicy="no-referrer"
        className={`object-cover ${className}`}
      />
    );
  }
  return (
    <span
      className={`inline-flex items-end justify-center overflow-hidden bg-inset ${className}`}
      aria-hidden="true"
    >
      <FluumiBlob variant={variantForAvatarId(avatarId)} className={`h-full w-full ${blobClassName}`} />
    </span>
  );
}
