import { useState } from 'react';
import type { AvatarConfig } from '../types/family';

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skinTone: '#EAC0A2',
  hairStyle: 'parted',
  hairColor: '#4A3222',
  clothingStyle: 'sweater',
  clothingColor: '#1B3B2B',
  accessory: 'none',
  expression: 'warm',
  backgroundTone: '#E9EFE7',
};

export function PersonAvatar({
  config,
  size = 64,
  className = '',
  title = 'Family member illustration',
}: {
  config?: Partial<AvatarConfig> | null;
  size?: number;
  className?: string;
  title?: string;
}) {
  const c: AvatarConfig = { ...DEFAULT_AVATAR_CONFIG, ...(config || {}) };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={title}
      className={className}
    >
      <rect width="120" height="120" rx="60" fill={c.backgroundTone} />

      {/* Back hair for long/wavy/curly/hijab */}
      {c.hairStyle === 'long' && (
        <path
          d="M32 52 C28 76, 30 98, 36 106 L84 106 C90 98, 92 76, 88 52 C85 30, 35 30, 32 52 Z"
          fill={c.hairColor}
        />
      )}
      {c.hairStyle === 'wavy' && (
        <path
          d="M30 50 C25 66, 28 84, 34 94 L86 94 C92 84, 95 66, 90 50 C85 28, 35 28, 30 50 Z"
          fill={c.hairColor}
        />
      )}
      {c.hairStyle === 'curly' && (
        <g fill={c.hairColor}>
          <circle cx="34" cy="48" r="13" />
          <circle cx="86" cy="48" r="13" />
          <circle cx="31" cy="64" r="11" />
          <circle cx="89" cy="64" r="11" />
          <circle cx="44" cy="33" r="13" />
          <circle cx="76" cy="33" r="13" />
          <circle cx="60" cy="28" r="14" />
        </g>
      )}
      {c.hairStyle === 'bun' && <circle cx="60" cy="23" r="13" fill={c.hairColor} />}
      {c.hairStyle === 'hijab' && (
        <path
          d="M27 56 C27 25, 93 25, 93 56 L96 108 L24 108 Z"
          fill={c.hairColor}
        />
      )}

      {/* Shoulders & Clothing */}
      <path
        d="M22 118 C24 94, 40 86, 60 86 C80 86, 96 94, 98 118 Z"
        fill={c.clothingColor}
      />
      {c.clothingStyle === 'collar' && (
        <>
          <polygon points="48,87 60,101 52,104" fill="#FAF6EE" opacity="0.92" />
          <polygon points="72,87 60,101 68,104" fill="#FAF6EE" opacity="0.92" />
        </>
      )}
      {c.clothingStyle === 'vest' && (
        <path d="M47 87 L60 112 L73 87 Z" fill="#FAF6EE" opacity="0.88" />
      )}
      {c.clothingStyle === 'traditional' && (
        <path
          d="M46 87 Q60 98 74 87"
          stroke="#D7B05A"
          strokeWidth="3"
          fill="none"
        />
      )}
      {c.clothingStyle === 'jacket' && (
        <line x1="60" y1="88" x2="60" y2="118" stroke="#FAF6EE" strokeWidth="2.5" opacity="0.7" />
      )}

      {/* Neck */}
      <rect x="51" y="73" width="18" height="18" rx="8" fill={c.skinTone} />
      <path d="M51 79 Q60 85 69 79 L69 74 L51 74 Z" fill="#000000" opacity="0.08" />

      {/* Ears */}
      <circle cx="36" cy="56" r="5.5" fill={c.skinTone} />
      <circle cx="84" cy="56" r="5.5" fill={c.skinTone} />

      {/* Earrings accessory */}
      {c.accessory === 'earrings' && (
        <>
          <circle cx="36" cy="63" r="2.6" fill="#D7B05A" />
          <circle cx="84" cy="63" r="2.6" fill="#D7B05A" />
        </>
      )}

      {/* Head */}
      <rect x="37" y="30" width="46" height="50" rx="23" fill={c.skinTone} />

      {/* Facial Features */}
      {/* Cheeks */}
      <circle cx="46" cy="61" r="4" fill="#D97A6C" opacity="0.22" />
      <circle cx="74" cy="61" r="4" fill="#D97A6C" opacity="0.22" />

      {/* Eyes & Brows */}
      {c.expression === 'serene' ? (
        <>
          <path d="M46 53 Q50 50 54 53" stroke="#2D2520" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M66 53 Q70 50 74 53" stroke="#2D2520" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="50" cy="53" r="2.7" fill="#2D2520" />
          <circle cx="70" cy="53" r="2.7" fill="#2D2520" />
          <circle cx="50.8" cy="52" r="0.9" fill="#FFFFFF" />
          <circle cx="70.8" cy="52" r="0.9" fill="#FFFFFF" />
        </>
      )}

      <path d="M45 47 Q50 45 54 47" stroke={c.hairColor} strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.75" />
      <path d="M66 47 Q70 45 75 47" stroke={c.hairColor} strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.75" />

      {/* Nose */}
      <path d="M60 54 Q62 59 59 61" stroke="#000000" strokeOpacity="0.18" strokeWidth="1.8" fill="none" strokeLinecap="round" />

      {/* Mouth */}
      {c.expression === 'warm' && (
        <path d="M52 67 Q60 73 68 67" stroke="#5A342B" strokeWidth="2.3" fill="none" strokeLinecap="round" />
      )}
      {c.expression === 'gentle' && (
        <path d="M54 68 Q60 71 66 68" stroke="#5A342B" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
      {c.expression === 'proud' && (
        <path d="M52 66 Q60 74 68 66 Z" fill="#FFFFFF" stroke="#5A342B" strokeWidth="1.6" />
      )}
      {c.expression === 'serene' && (
        <path d="M54 68 Q60 72 66 68" stroke="#5A342B" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}

      {/* Facial hair accessories */}
      {c.accessory === 'mustache' && (
        <path
          d="M50 65 Q55 61 60 64 Q65 61 70 65 Q65 67 60 65 Q55 67 50 65 Z"
          fill={c.hairColor}
        />
      )}
      {c.accessory === 'beard' && (
        <path
          d="M39 58 C39 76, 48 84, 60 84 C72 84, 81 76, 81 58 C78 65, 71 66, 60 66 C49 66, 42 65, 39 58 Z"
          fill={c.hairColor}
          opacity="0.92"
        />
      )}

      {/* Front Hair Styles */}
      {c.hairStyle === 'short' && (
        <path
          d="M36 47 C36 28, 84 28, 84 47 C79 38, 69 36, 60 36 C50 36, 41 39, 36 47 Z"
          fill={c.hairColor}
        />
      )}
      {c.hairStyle === 'parted' && (
        <path
          d="M36 48 C35 27, 85 27, 84 48 C78 39, 68 35, 58 38 C51 40, 42 38, 36 48 Z"
          fill={c.hairColor}
        />
      )}
      {(c.hairStyle === 'long' || c.hairStyle === 'wavy' || c.hairStyle === 'bun') && (
        <path
          d="M36 48 C36 28, 84 28, 84 48 C75 37, 65 36, 60 40 C55 36, 45 37, 36 48 Z"
          fill={c.hairColor}
        />
      )}
      {c.hairStyle === 'bald' && (
        <path
          d="M36 48 C37 42, 39 40, 41 44 M84 48 C83 42, 81 40, 79 44"
          stroke={c.hairColor}
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}
      {c.hairStyle === 'hijab' && (
        <path
          d="M33 50 C33 27, 87 27, 87 50 C81 36, 39 36, 33 50 Z"
          fill={c.hairColor}
        />
      )}

      {/* Glasses */}
      {c.accessory === 'glasses' && (
        <g stroke="#3B322C" strokeWidth="2" fill="rgba(255,255,255,0.18)">
          <rect x="42" y="48" width="15" height="10" rx="3" />
          <rect x="63" y="48" width="15" height="10" rx="3" />
          <line x1="57" y1="53" x2="63" y2="53" />
        </g>
      )}
      {c.accessory === 'round_glasses' && (
        <g stroke="#6D4C3D" strokeWidth="2" fill="rgba(255,255,255,0.18)">
          <circle cx="50" cy="53" r="7" />
          <circle cx="70" cy="53" r="7" />
          <line x1="57" y1="53" x2="63" y2="53" />
        </g>
      )}

      {/* Hat accessory */}
      {c.accessory === 'hat' && (
        <g>
          <path d="M35 36 C38 20, 82 20, 85 36 Z" fill="#5C4033" />
          <rect x="27" y="34" width="66" height="6" rx="3" fill="#462F25" />
          <rect x="37" y="31" width="46" height="3.5" fill="#B88B32" />
        </g>
      )}
    </svg>
  );
}

/**
 * Consistent profile portrait component used across Tree, Cards, Search, Directory, and Approvals.
 * Always prioritizes uploaded photographs over cartoon avatars.
 */
export function ProfilePortrait({
  fullName,
  photoUrl,
  thumbUrl,
  avatarConfig,
  size = 64,
  preferThumb = true,
  className = '',
}: {
  fullName: string;
  photoUrl?: string | null;
  thumbUrl?: string | null;
  avatarConfig?: Partial<AvatarConfig> | null;
  size?: number;
  preferThumb?: boolean;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const src = preferThumb ? thumbUrl || photoUrl : photoUrl || thumbUrl;

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={`Portrait of ${fullName}`}
        width={size}
        height={size}
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className={`rounded-full object-cover shrink-0 ${className}`}
      />
    );
  }

  return (
    <PersonAvatar
      config={avatarConfig}
      size={size}
      title={`Illustrated portrait of ${fullName}`}
      className={`rounded-full shrink-0 ${className}`}
    />
  );
}
