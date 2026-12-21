import type { AvatarConfig } from '../types/family';
import { DEFAULT_AVATAR_CONFIG, PersonAvatar } from './PersonAvatar';

const SKIN_TONES = [
  { label: 'Porcelain', value: '#F7D7C4' },
  { label: 'Warm Light', value: '#EAC0A2' },
  { label: 'Golden Tan', value: '#D49E7A' },
  { label: 'Caramel', value: '#B57B56' },
  { label: 'Chestnut', value: '#8B5638' },
  { label: 'Deep Espresso', value: '#5E3924' },
];

const HAIR_COLORS = [
  { label: 'Black', value: '#231F20' },
  { label: 'Dark Brown', value: '#4A3222' },
  { label: 'Chestnut', value: '#7C5032' },
  { label: 'Honey', value: '#B7844C' },
  { label: 'Blonde', value: '#D6B88D' },
  { label: 'Auburn', value: '#8C3B2B' },
  { label: 'Silver', value: '#A9A9AE' },
  { label: 'White', value: '#E5E7EB' },
];

const HAIR_STYLES: Array<{ label: string; value: AvatarConfig['hairStyle'] }> = [
  { label: 'Parted', value: 'parted' },
  { label: 'Short', value: 'short' },
  { label: 'Wavy', value: 'wavy' },
  { label: 'Long', value: 'long' },
  { label: 'Curly', value: 'curly' },
  { label: 'Bun', value: 'bun' },
  { label: 'Headscarf', value: 'hijab' },
  { label: 'Bald / Thinning', value: 'bald' },
];

const CLOTHING_STYLES: Array<{ label: string; value: AvatarConfig['clothingStyle'] }> = [
  { label: 'Sweater', value: 'sweater' },
  { label: 'Collared Shirt', value: 'collar' },
  { label: 'Vest', value: 'vest' },
  { label: 'Jacket', value: 'jacket' },
  { label: 'Heritage Collar', value: 'traditional' },
];

const CLOTHING_COLORS = [
  '#1B3B2B',
  '#4F6D58',
  '#8B5E3C',
  '#A67C37',
  '#3D4F63',
  '#7A3E48',
  '#5E4B6E',
];

const ACCESSORIES: Array<{ label: string; value: AvatarConfig['accessory'] }> = [
  { label: 'None', value: 'none' },
  { label: 'Glasses', value: 'glasses' },
  { label: 'Round Glasses', value: 'round_glasses' },
  { label: 'Beard', value: 'beard' },
  { label: 'Mustache', value: 'mustache' },
  { label: 'Earrings', value: 'earrings' },
  { label: 'Heritage Hat', value: 'hat' },
];

export function AvatarCustomizer({
  value,
  onChange,
}: {
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
}) {
  const current = { ...DEFAULT_AVATAR_CONFIG, ...value };

  const update = <K extends keyof AvatarConfig>(key: K, val: AvatarConfig[K]) => {
    onChange({ ...current, [key]: val });
  };

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-5">
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="p-2 rounded-full border-2 border-[var(--border-warm)] bg-[var(--bg-canvas)]">
          <PersonAvatar config={current} size={108} title="Avatar preview" />
        </div>
        <div>
          <h3 className="font-serif-heritage text-xl font-semibold">
            Illustrated Portrait Builder
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            Choose skin tone, hairstyle, clothing, and accessories. If a real photo is uploaded later, the photo will automatically appear instead.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-semibold mb-2">Skin Tone</label>
          <div className="flex flex-wrap gap-2">
            {SKIN_TONES.map((tone) => (
              <button
                key={tone.value}
                type="button"
                aria-label={tone.label}
                title={tone.label}
                onClick={() => update('skinTone', tone.value)}
                className={`w-10 h-10 rounded-full border-2 transition-transform ${
                  current.skinTone === tone.value
                    ? 'scale-110 border-[var(--accent-gold)] ring-2 ring-[var(--accent-gold)]'
                    : 'border-[var(--border-warm)]'
                }`}
                style={{ backgroundColor: tone.value }}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">Hair Style</label>
          <div className="flex flex-wrap gap-2">
            {HAIR_STYLES.map((hs) => (
              <button
                key={hs.value}
                type="button"
                onClick={() => update('hairStyle', hs.value)}
                className={`px-3 py-1.5 rounded-xl text-sm border transition-colors ${
                  current.hairStyle === hs.value
                    ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-warm)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                {hs.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">Hair Colour</label>
          <div className="flex flex-wrap gap-2">
            {HAIR_COLORS.map((hc) => (
              <button
                key={hc.value}
                type="button"
                aria-label={hc.label}
                title={hc.label}
                onClick={() => update('hairColor', hc.value)}
                className={`w-9 h-9 rounded-full border-2 transition-transform ${
                  current.hairColor === hc.value
                    ? 'scale-110 border-[var(--accent-gold)] ring-2 ring-[var(--accent-gold)]'
                    : 'border-[var(--border-warm)]'
                }`}
                style={{ backgroundColor: hc.value }}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Clothing</label>
            <div className="flex flex-wrap gap-2">
              {CLOTHING_STYLES.map((cs) => (
                <button
                  key={cs.value}
                  type="button"
                  onClick={() => update('clothingStyle', cs.value)}
                  className={`px-3 py-1.5 rounded-xl text-sm border ${
                    current.clothingStyle === cs.value
                      ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                  }`}
                >
                  {cs.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-2">Clothing Colour</label>
            <div className="flex flex-wrap gap-2">
              {CLOTHING_COLORS.map((cc) => (
                <button
                  key={cc}
                  type="button"
                  aria-label={`Clothing color ${cc}`}
                  onClick={() => update('clothingColor', cc)}
                  className={`w-9 h-9 rounded-full border-2 ${
                    current.clothingColor === cc
                      ? 'scale-110 border-[var(--accent-gold)] ring-2 ring-[var(--accent-gold)]'
                      : 'border-[var(--border-warm)]'
                  }`}
                  style={{ backgroundColor: cc }}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">Accessories</label>
          <div className="flex flex-wrap gap-2">
            {ACCESSORIES.map((acc) => (
              <button
                key={acc.value}
                type="button"
                onClick={() => update('accessory', acc.value)}
                className={`px-3 py-1.5 rounded-xl text-sm border ${
                  current.accessory === acc.value
                    ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                }`}
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
