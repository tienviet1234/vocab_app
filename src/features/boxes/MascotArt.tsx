import { ART, C, RARITY_COLOR } from '@/constants/colors'
import { RARITY_INFO, type Accessory, type Mascot } from '../../../server/src/utils/mascots'

/** Original mascot drawn from its parameters. `hidden` = not collected yet (silhouette + "?"). */
export function MascotArt({ mascot, size = 120, hidden = false }: { mascot: Mascot; size?: number; hidden?: boolean }) {
  const body = hidden ? ART.silhouette : mascot.body
  const belly = hidden ? ART.silhouette : mascot.belly
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={hidden ? 'Linh vật chưa có' : mascot.name}>
      {mascot.rarity === 'legendary' && !hidden && (
        <circle cx="60" cy="66" r="54" fill={ART.goldLight} opacity="0.55" className="mascot-glow" />
      )}
      {!hidden && mascot.accessories.filter(isBehind).map((a) => <Acc key={a} a={a} body={body} />)}
      <ellipse cx="44" cy="104" rx="10" ry="6" fill={body} />
      <ellipse cx="76" cy="104" rx="10" ry="6" fill={body} />
      <ellipse cx="60" cy="70" rx="38" ry="36" fill={body} />
      <ellipse cx="60" cy="82" rx="24" ry="18" fill={belly} />
      {hidden ? (
        <text x="60" y="80" textAnchor="middle" fontSize="40" fontWeight="900" fill={C.white}>?</text>
      ) : (
        <>
          <circle cx="47" cy="62" r="7" fill={ART.white} />
          <circle cx="73" cy="62" r="7" fill={ART.white} />
          <circle cx="48" cy="63" r="3.6" fill={ART.ink} />
          <circle cx="74" cy="63" r="3.6" fill={ART.ink} />
          <circle cx="49.3" cy="61.6" r="1.2" fill={ART.white} />
          <circle cx="75.3" cy="61.6" r="1.2" fill={ART.white} />
          <ellipse cx="38" cy="74" rx="5" ry="3" fill={ART.cheek} opacity="0.7" />
          <ellipse cx="82" cy="74" rx="5" ry="3" fill={ART.cheek} opacity="0.7" />
          <path d="M54 74 Q60 80 66 74" stroke={ART.ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          {mascot.accessories.filter((a) => !isBehind(a)).map((a) => <Acc key={a} a={a} body={body} />)}
        </>
      )}
    </svg>
  )
}

const isBehind = (a: Accessory) => a === 'catEars' || a === 'bunnyEars' || a === 'pencil' || a === 'horns'

function Acc({ a, body }: { a: Accessory; body: string }) {
  switch (a) {
    case 'sprout':
      return (
        <g>
          <path d="M60 36 V22" stroke={ART.leaf} strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="52" cy="20" rx="8" ry="4.5" fill={ART.leaf} transform="rotate(-25 52 20)" />
          <ellipse cx="68" cy="18" rx="8" ry="4.5" fill={ART.leaf} transform="rotate(25 68 18)" />
        </g>
      )
    case 'mushroom':
      return (
        <g>
          <path d="M20 54 Q60 2 100 54 Z" fill={ART.capRed} />
          <circle cx="45" cy="36" r="5" fill={ART.white} />
          <circle cx="66" cy="28" r="6" fill={ART.white} />
          <circle cx="82" cy="44" r="4" fill={ART.white} />
        </g>
      )
    case 'catEars':
      return (
        <g fill={body}>
          <path d="M28 52 L32 22 L52 38 Z" />
          <path d="M92 52 L88 22 L68 38 Z" />
        </g>
      )
    case 'bunnyEars':
      return (
        <g fill={body}>
          <ellipse cx="46" cy="22" rx="8" ry="22" transform="rotate(-12 46 22)" />
          <ellipse cx="74" cy="22" rx="8" ry="22" transform="rotate(12 74 22)" />
        </g>
      )
    case 'glasses':
      return (
        <g stroke={ART.ink} strokeWidth="2.5" fill="none">
          <circle cx="47" cy="62" r="11" />
          <circle cx="73" cy="62" r="11" />
          <path d="M58 62 H62" />
        </g>
      )
    case 'bow':
      return (
        <g>
          <path d="M78 38 L66 30 L66 46 Z" fill={ART.capRed} />
          <path d="M78 38 L90 30 L90 46 Z" fill={ART.capRed} />
          <circle cx="78" cy="38" r="4" fill={ART.cheek} />
        </g>
      )
    case 'antenna':
      return (
        <g stroke={ART.ink} strokeWidth="2.5" strokeLinecap="round">
          <path d="M50 36 L42 18" />
          <path d="M70 36 L78 18" />
          <circle cx="42" cy="16" r="4" fill={ART.gold} stroke="none" />
          <circle cx="78" cy="16" r="4" fill={ART.gold} stroke="none" />
        </g>
      )
    case 'book':
      return (
        <g>
          <path d="M40 84 L60 88 L80 84 L80 102 L60 106 L40 102 Z" fill={ART.white} stroke={ART.ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M60 88 V106" stroke={ART.ink} strokeWidth="2" />
          <path d="M45 91 H55 M45 96 H55 M65 91 H75 M65 96 H75" stroke={ART.silhouette} strokeWidth="2" />
        </g>
      )
    case 'horns':
      return (
        <g fill={ART.horn} stroke={ART.wood} strokeWidth="1.5">
          <path d="M38 42 Q30 22 42 20 Q40 32 48 38 Z" />
          <path d="M82 42 Q90 22 78 20 Q80 32 72 38 Z" />
        </g>
      )
    case 'pencil':
      return (
        <g transform="rotate(35 96 50)">
          <rect x="90" y="16" width="12" height="56" fill={ART.gold} stroke={ART.ink} strokeWidth="1.5" />
          <rect x="90" y="10" width="12" height="8" fill={ART.pencilPink} stroke={ART.ink} strokeWidth="1.5" />
          <path d="M90 72 L96 84 L102 72 Z" fill={ART.horn} stroke={ART.ink} strokeWidth="1.5" />
        </g>
      )
    case 'star':
      return <path d="M60 10 L64.5 21 L76 21.5 L67 28.5 L70 40 L60 33.5 L50 40 L53 28.5 L44 21.5 L55.5 21 Z" fill={ART.gold} stroke={ART.wood} strokeWidth="1" />
    case 'flower':
      return (
        <g transform="translate(84 38)">
          {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="0" cy="-7" rx="5" ry="7" fill={ART.white} transform={`rotate(${r})`} />)}
          <circle r="4.5" fill={ART.gold} />
        </g>
      )
    case 'headphones':
      return (
        <g>
          <path d="M24 66 Q24 24 60 24 Q96 24 96 66" stroke={ART.ink} strokeWidth="5" fill="none" />
          <rect x="16" y="58" width="14" height="22" rx="6" fill={ART.capRed} />
          <rect x="90" y="58" width="14" height="22" rx="6" fill={ART.capRed} />
        </g>
      )
    case 'crown':
      return (
        <g>
          <path d="M40 40 L42 18 L52 30 L60 14 L68 30 L78 18 L80 40 Z" fill={ART.gold} stroke={ART.wood} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="60" cy="32" r="3" fill={ART.capRed} />
        </g>
      )
    case 'unicornHorn':
      return (
        <g>
          <path d="M54 38 L60 6 L66 38 Z" fill={ART.goldLight} stroke={ART.gold} strokeWidth="1.5" />
          <path d="M56 30 L64 27 M57 22 L63 19" stroke={ART.gold} strokeWidth="1.5" />
        </g>
      )
    case 'partyHat':
      return (
        <g>
          <path d="M44 38 L60 4 L76 38 Z" fill={ART.gold} />
          <path d="M50 26 L70 26 M54 16 L66 16" stroke={ART.capRed} strokeWidth="3" />
          <circle cx="60" cy="4" r="4" fill={ART.cheek} />
        </g>
      )
  }
}

export function RarityLabel({ mascot }: { mascot: Mascot }) {
  const { stars, label } = RARITY_INFO[mascot.rarity]
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold" style={{ background: RARITY_COLOR[mascot.rarity], color: C.white }}>
      {'★'.repeat(stars)} {label}
    </span>
  )
}
