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
  /** Mint as TEXT (≥ 4.5:1 on white and on sunSoft); `mint` stays for fills. */
  mintInk: '#13703F',
  danger: '#D93A3A',
  dangerSoft: '#FDE7E7',
  ink: '#1E1B3A',
  muted: '#6B6890',
  line: '#E6E3F5',
  bg: '#F7F5FF',
  white: '#FFFFFF',
} as const

/** "Bảng thi đua" (class leaderboard): a deep purple felt board, white sticker tiles, podium metals. */
export const BOARD = {
  field: '#2C1C7A',
  fieldDeep: '#1F135C',
  /** Secondary text on the field (tinted from the field's hue, ≥ 4.5:1 on it). */
  soft: '#D6CCFF',
  line: '#4A389E',
  gold: '#FFC83D',
  goldDeep: '#B07A00',
  silver: '#D5DAE6',
  silverDeep: '#5E6680',
  bronze: '#F2A36B',
  bronzeDeep: '#8E4A1C',
  sticker: '#2FD27F',
  stickerInk: '#0B4A2A',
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

/** "Sân lớp": a bright morning yard (classroom TV in a lit room, the app by day). */
export const YARD = {
  skyTop: '#BFE3FF',
  skyLow: '#EAF6FF',
  sunGlow: '#FFE9A3',
  cloud: '#FFFFFF',
  hillBack: '#A8DE86',
  hillMid: '#86CF6E',
  grass: '#6CC260',
  grassDeep: '#4FA94C',
  /** Text on the sky (≥ 4.5:1 on skyTop). */
  skyInk: '#17406B',
  trunk: '#B97A45',
  leaf: '#3E9E4F',
  leafLight: '#5DBE63',
  shadow: 'rgba(30, 60, 30, 0.22)',
  bubbleShadow: 'rgba(30, 27, 58, 0.20)',
  /** A child without a mascot yet is a little sprout in their own colour (body, belly). */
  sprouts: [
    ['#5CC46B', '#C9F2C4'], ['#58B4F0', '#CFEBFF'], ['#F59BC0', '#FFE3EF'],
    ['#FFB547', '#FFE9C2'], ['#A98BF5', '#E7DEFF'], ['#FF8A6B', '#FFE0D6'],
  ] as const,
} as const

export const RARITY_COLOR = {
  common: '#8A93A6',
  rare: '#3B82F6',
  epic: '#A855F7',
  legendary: '#F4B400',
} as const

/** Avatar frames, one per mascot set (ids in server/src/utils/collectionRules.ts): ring from → to, inner disc. */
export const FRAME: Record<string, { from: string; to: string; inner: string }> = {
  'vuon-nho': { from: '#3FAE55', to: '#B6E86A', inner: '#F1FBEA' },
  'ban-thu': { from: '#FF7A59', to: '#FFC83D', inner: '#FFF4EC' },
  'bau-troi': { from: '#4FB3F2', to: '#B8A6FF', inner: '#EEF6FF' },
  'lau-dai-chu': { from: '#F4B400', to: '#A855F7', inner: '#FFF8E1' },
}

export const APP_NAME = 'Sổ Từ'

/**
 * Study-time heat map (student record): one hue (the brand purple), light → dark, for "more
 * minutes". Step 0 = no study (the page background). Sequential: never a rainbow.
 */
export const HEAT = ['#F7F5FF', '#E4DCFF', '#C3B2FA', '#9B82F0', '#7457E0', '#4129A8'] as const
