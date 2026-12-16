import { useMemo } from 'react'
import { encode } from 'uqr'
import { C } from '@/constants/colors'

/**
 * A QR code drawn on this device (uqr, no outside service): one SVG path of dark modules.
 * `label` is what a screen reader says — never the encoded address (a login card's QR is a key).
 */
export function QrCode({ value, size = 200, label, testId }: { value: string; size?: number; label: string; testId?: string }) {
  const { path, n } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 })
    let d = ''
    qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z` }))
    return { path: d, n: qr.size }
  }, [value])
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges" data-testid={testId} data-qr-value={value}>
      <rect width={n} height={n} fill={C.white} />
      <path d={path} fill={C.ink} />
    </svg>
  )
}
