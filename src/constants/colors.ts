/** The ONLY place colors are defined — components use C.*, never raw hex. */
export const C = {
  brand: '#5B3FD6',
  brandDark: '#4129A8',
  brandSoft: '#EEE9FF',
  sun: '#FFC83D',
  sunSoft: '#FFF4D6',
  coral: '#FF7A59',
  coralSoft: '#FFE9E2',
  mint: '#1FA463',
  mintSoft: '#E1F7EB',
  danger: '#D93A3A',
  dangerSoft: '#FDE7E7',
  ink: '#1E1B3A',
  muted: '#6B6890',
  line: '#E6E3F5',
  bg: '#F7F5FF',
  white: '#FFFFFF',
} as const

/** Fixed colours of the mascot/box drawings (mascot body colours live in server/src/utils/mascots.ts). */
export const ART = {
  ink: '#2B2340',
  white: '#FFFFFF',
  cheek: '#FF8FA3',
  gold: '#F4B400',
  goldLight: '#FFE07A',
  capRed: '#E5484D',
  leaf: '#3FAE55',
  wood: '#C98B4E',
  horn: '#F5E6C8',
  pencilPink: '#FF9EB0',
  silhouette: '#D9D4EE',
} as const

export const RARITY_COLOR = {
  common: '#8A93A6',
  rare: '#3B82F6',
  epic: '#A855F7',
  legendary: '#F4B400',
} as const

export const APP_NAME = 'Sổ Từ'
