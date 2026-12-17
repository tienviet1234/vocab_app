import { useEffect, useRef, useState } from 'react'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { cameraProblem } from '@/business/scan'

const EVERY_MS = 160
/** Longest side handed to the decoder: enough for a code on the board, light enough for an old phone. */
const MAX_SIDE = 800

/**
 * Reads QR codes inside the app, so "em không có Zalo / không có app quét" is no reason not to
 * come in. Pictures are read on this device only: nothing is saved, nothing is sent. The camera
 * opens on a tap (the caller shows this) and is off as soon as a code is accepted or it closes.
 * `onText` returns a message when the code is not the wanted one (scanning goes on), null = done.
 */
export function QrScanner({ onText, onClose }: { onText: (text: string) => string | null; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const take = useRef(onText)
  useEffect(() => { take.current = onText }, [onText])
  const [problem, setProblem] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [on, setOn] = useState(false)

  useEffect(() => {
    let ended = false
    let timer = 0
    let stream: MediaStream | null = null
    const off = () => { ended = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
    const begin = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('no camera access', 'NotSupportedError')
        // The decoder loads together with the camera, only for who scans.
        const [{ default: jsQR }, s] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }),
        ])
        stream = s
        if (ended) { off(); return }
        const v = video.current!
        v.srcObject = s
        await v.play()
        if (ended) return
        setOn(true)
        const canvas = document.createElement('canvas')
        const g = canvas.getContext('2d', { willReadFrequently: true })!
        let last = ''
        let n = 0
        const look = () => {
          if (ended) return
          const w = v.videoWidth, h = v.videoHeight
          if (w && h) {
            // Every other look takes only the middle, at full sharpness: a child at the back of the room.
            const part = n++ % 2 ? 0.5 : 1
            const sw = w * part, sh = h * part
            const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh))
            canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale)
            g.drawImage(v, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height)
            const text = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data
            if (text && text !== last) {
              last = text
              const refused = take.current(text)
              if (refused == null) { off(); return }
              setHint(refused)
            }
          }
          timer = window.setTimeout(look, EVERY_MS)
        }
        look()
      } catch (e) {
        stream?.getTracks().forEach((t) => t.stop())
        if (!ended) setProblem(cameraProblem((e as Error)?.name))
      }
    }
    void begin()
    return off
  }, [])

  return (
    <div className="space-y-3" data-testid="qr-scanner">
      {problem ? <Alert kind="info">{problem}</Alert> : (
        <div className="relative aspect-square overflow-hidden rounded-[28px]" style={{ background: C.ink }}>
          <video ref={video} muted playsInline className="h-full w-full object-cover" aria-label="Hình từ camera" />
          <div className="pointer-events-none absolute inset-[18%] rounded-3xl" style={{ border: `4px solid ${C.sun}` }} aria-hidden="true" />
          {!on && <p className="absolute inset-0 flex items-center justify-center px-6 text-center font-extrabold" style={{ color: C.white }}>Đang mở camera... Máy hỏi thì em bấm Cho phép.</p>}
        </div>
      )}
      {on && !problem && <p className="text-center font-bold" style={{ color: C.ink }} role="status">{hint ?? 'Đưa mã trên bảng vào khung vàng.'}</p>}
      <Btn kind="ghost" className="w-full" onClick={onClose}>{problem ? 'Đóng' : 'Tắt camera'}</Btn>
    </div>
  )
}
