import type { AvatarConfig, GenderOption } from '../types/domain.js';

export const SKIN_TONES = ['#F7D7C4', '#EAC0A2', '#D49E7A', '#B57B56', '#8B5638', '#5E3924'];
export const HAIR_COLORS = ['#231F20', '#4A3222', '#7C5032', '#B7844C', '#D6B88D', '#8C3B2B', '#A9A9AE', '#E5E7EB'];
export const CLOTHING_COLORS = ['#1B3B2B', '#4F6D58', '#8B5E3C', '#A67C37', '#3D4F63', '#7A3E48', '#5E4B6E'];
export const BG_TONES = ['#E9EFE7', '#F5EFE2', '#E5ECEA', '#EFE7DF', '#E7EBF0'];

export const DEFAULT_AVATAR: AvatarConfig = {
  skinTone: '#EAC0A2',
  hairStyle: 'parted',
  hairColor: '#4A3222',
  clothingStyle: 'sweater',
  clothingColor: '#1B3B2B',
  accessory: 'none',
  expression: 'warm',
  backgroundTone: '#E9EFE7',
};

export function parseAvatarConfig(raw: string | null | undefined, gender?: GenderOption | null): AvatarConfig {
  if (!raw || raw === '{}') {
    return {
      ...DEFAULT_AVATAR,
      hairStyle: gender === 'female' ? 'wavy' : 'parted',
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AvatarConfig>;
    return {
      ...DEFAULT_AVATAR,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_AVATAR };
  }
}
