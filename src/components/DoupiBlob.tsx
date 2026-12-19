export type DoupiVariant = 'pink' | 'olive' | 'blue' | 'forest' | 'cream';

const VARIANT_COLORS: Record<DoupiVariant, string> = {
  pink: '#FF8FC7',
  olive: '#8A9A4B',
  blue: '#93A9BC',
  forest: '#1F4636',
  cream: '#FFF6E3',
};

interface DoupiBlobProps {
  variant?: DoupiVariant;
  mood?: 'open' | 'happy' | 'calm';
  className?: string;
}

/** Flat blob character in the Doupi style: a soft dome with two curious eyes. */
export function DoupiBlob({ variant = 'pink', mood = 'open', className = '' }: DoupiBlobProps) {
  const fill = VARIANT_COLORS[variant];
  const stroke = variant === 'cream' ? '#16130F' : 'none';
  return (
    <svg viewBox="0 0 200 170" className={className} role="img" aria-label="Doupi" focusable="false">
      <path
        d="M14 166 C14 78 52 22 100 22 C148 22 186 78 186 166 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={variant === 'cream' ? 5 : 0}
      />
      {mood === 'happy' ? (
        <>
          <path d="M62 92 Q74 80 86 92" fill="none" stroke="#16130F" strokeWidth="7" strokeLinecap="round" />
          <path d="M114 92 Q126 80 138 92" fill="none" stroke="#16130F" strokeWidth="7" strokeLinecap="round" />
          <path d="M84 118 Q100 132 116 118" fill="none" stroke="#16130F" strokeWidth="7" strokeLinecap="round" />
        </>
      ) : mood === 'calm' ? (
        <>
          <path d="M62 96 Q74 104 86 96" fill="none" stroke="#16130F" strokeWidth="7" strokeLinecap="round" />
          <path d="M114 96 Q126 104 138 96" fill="none" stroke="#16130F" strokeWidth="7" strokeLinecap="round" />
          <path d="M88 120 Q100 128 112 120" fill="none" stroke="#16130F" strokeWidth="6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="72" cy="88" rx="17" ry="20" fill="#FFFFFF" />
          <ellipse cx="128" cy="88" rx="17" ry="20" fill="#FFFFFF" />
          <circle cx="76" cy="82" r="8" fill="#16130F" />
          <circle cx="132" cy="82" r="8" fill="#16130F" />
          <circle cx="79" cy="79" r="2.6" fill="#FFFFFF" />
          <circle cx="135" cy="79" r="2.6" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}

export function DoupiWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-black lowercase tracking-[-0.045em] ${className}`}>
      doupi<span className="text-[#FF8FC7]">.</span>
    </span>
  );
}

function variantForAvatarId(avatarId?: string): DoupiVariant {
  switch (avatarId) {
    case 'doupi_olive':
    case 'cuiudo_hero':
      return 'olive';
    case 'doupi_blue':
    case 'cuiudo_point':
      return 'blue';
    case 'doupi_forest':
    case 'cuiudo_crown':
      return 'forest';
    case 'doupi_cream':
    case 'cuiudo_headset':
      return 'cream';
    default:
      // 'doupi_pink', legacy 'cuiudo_bust' and anything unknown.
      return 'pink';
  }
}

interface UserAvatarProps {
  avatarId?: string;
  photoURL?: string;
  className?: string;
  blobClassName?: string;
}

/** Renders the Google photo when chosen, otherwise the matching Doupi blob. */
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
      className={`inline-flex items-end justify-center overflow-hidden bg-[#FFF6E3] ${className}`}
      aria-hidden="true"
    >
      <DoupiBlob variant={variantForAvatarId(avatarId)} className={`h-full w-full ${blobClassName}`} />
    </span>
  );
}
