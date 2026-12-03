import { ART, C } from '@/constants/colors'

/** Gift box: common = purple/yellow, rare = coral/gold with sparkles. */
export function BoxArt({ tier, size = 96, className = '' }: { tier: 'common' | 'rare'; size?: number; className?: string }) {
  const body = tier === 'rare' ? C.coral : C.brand
  const lid = tier === 'rare' ? C.coral : C.brandDark
  const ribbon = tier === 'rare' ? ART.gold : C.sun
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label={tier === 'rare' ? 'Hộp hiếm' : 'Hộp thường'}>
      {tier === 'rare' && (
        <g fill={ART.gold}>
          <path d="M12 18 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
          <path d="M86 12 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5z" />
          <path d="M88 60 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5z" />
        </g>
      )}
      <rect x="18" y="44" width="64" height="46" rx="6" fill={body} />
      <rect x="12" y="32" width="76" height="16" rx="5" fill={lid} />
      <rect x="45" y="32" width="10" height="58" fill={ribbon} />
      <path d="M50 32 C38 14 24 22 34 30 Z" fill={ribbon} />
      <path d="M50 32 C62 14 76 22 66 30 Z" fill={ribbon} />
      <text x="50" y="76" textAnchor="middle" fontSize="20" fontWeight="900" fill={C.white} opacity="0.9">?</text>
    </svg>
  )
}
