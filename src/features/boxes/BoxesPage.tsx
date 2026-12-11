import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner, PageError } from '@/components/ui'
import { C, FRAME, RARITY_COLOR } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { boxService, type Box, type BoxesData } from '@/lib/boxService'
import { useSubmit } from '@/lib/useSubmit'
import { MASCOTS, MASCOT_BY_ID, RARITIES, RARITY_INFO } from '../../../server/src/utils/mascots'
import { shortDayLabel } from '@/business/lessonDays'
import { BoxArt } from './BoxArt'
import { MascotArt, RarityLabel } from './MascotArt'
import { MascotAvatar } from '@/features/points/boardParts'
import { MASCOT_SETS, MASCOT_SET_BY_ID, setProgress, setsCompletedBy } from '../../../server/src/utils/collectionRules'

/** /app/boxes — streak, boxes to open, the collection, how to earn and the odds. */
export function BoxesPage() {
  const q = useQuery({ queryKey: ['boxes'], queryFn: boxService.list })
  const [opening, setOpening] = useState<Box | null>(null)

  if (q.isLoading) return <Spinner />
  if (q.isError || !q.data) return <PageError>{errorMessage(q.error)}</PageError>
  const d = q.data

  return (
    <div className="space-y-6">
      <div>
        <Link to="/app" className="text-sm font-bold" style={{ color: C.muted }}>← Trang chủ</Link>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>🎁 Hộp mù</h1>
        <p style={{ color: C.muted }}>Học xong là có hộp. Bóc hộp để sưu tầm linh vật!</p>
      </div>

      <StreakCard streak={d.streak} />

      <Card className="space-y-4">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>Hộp chưa bóc ({d.unopened.length})</h2>
        {d.unopened.length === 0 ? (
          <p style={{ color: C.muted }}>Chưa có hộp nào. Học xong các từ của một buổi để nhận hộp nhé!</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {d.unopened.map((b) => (
              <button
                key={b.id} type="button" onClick={() => setOpening(b)}
                className="flex flex-col items-center gap-1 rounded-2xl p-3 transition hover:-translate-y-0.5"
                style={{ background: b.tier === 'rare' ? C.coralSoft : C.brandSoft, border: `2px solid ${b.tier === 'rare' ? C.coral : C.brand}` }}
                aria-label={`Bóc ${b.tier === 'rare' ? 'hộp hiếm' : 'hộp thường'}`}
              >
                <BoxArt tier={b.tier} size={80} className="box-wiggle" />
                <span className="text-sm font-extrabold" style={{ color: C.ink }}>{b.tier === 'rare' ? 'Hộp hiếm' : 'Hộp thường'}</span>
                <span className="text-xs font-semibold" style={{ color: C.muted }}>{reasonText(b)}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Collection data={d} />
      <HowToEarn odds={d.odds} />

      {opening && <OpenDialog box={opening} onClose={() => setOpening(null)} />}
    </div>
  )
}

function reasonText(b: Box): string {
  if (b.reason === 'streak') return `Chuỗi ${b.streakDays} ngày`
  if (b.reason === 'homework') return `Xong bài tập ${shortDayLabel(b.lessonDate ?? '')}`
  if (b.reason === 'homeworkStreak') return `${b.streakDays} buổi liền xong bài tập`
  return b.lessonDate ? `Học xong ${shortDayLabel(b.lessonDate)}` : 'Học xong 1 buổi'
}

export function StreakCard({ streak }: { streak: BoxesData['streak'] }) {
  // Flames lit in the current 3-day round; a just-reached milestone shows all lit.
  const lit = streak.days === 0 ? 0 : streak.days % streak.every || streak.every
  const flames = Array.from({ length: streak.every }, (_, i) => i < lit)
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="text-xl font-black" style={{ color: C.ink }}>🔥 Chuỗi {streak.days} ngày học liền</div>
        <p className="font-semibold" style={{ color: C.muted }}>
          {streak.studiedToday
            ? `Hôm nay em đã học rồi! Còn ${streak.toNextBox} ngày nữa là có hộp hiếm.`
            : streak.days > 0
              ? 'Học hôm nay để giữ chuỗi nhé!'
              : `Học ${streak.every} ngày liền để nhận 1 hộp hiếm.`}
        </p>
      </div>
      <div className="flex gap-1 text-3xl" aria-hidden>
        {flames.map((on, i) => <span key={i} style={{ opacity: on ? 1 : 0.2 }}>🔥</span>)}
      </div>
    </Card>
  )
}

function Collection({ data }: { data: BoxesData }) {
  const owned = new Map(data.collection.map((c) => [c.mascotId, c.count]))
  const progress = new Map(setProgress(owned.keys()).map((p) => [p.id, p]))
  const worn = data.avatar.frame
  const wear = useWearFrame()
  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>Bộ sưu tập</h2>
        <span className="font-extrabold" style={{ color: C.brand }}>{owned.size}/{MASCOTS.length} linh vật</span>
      </div>

      <div className="flex items-center gap-4 rounded-2xl p-3" style={{ background: C.brandSoft }} data-testid="my-avatar">
        <MascotAvatar mascotId={data.avatar.mascotId} frame={worn} size={84} />
        <div className="min-w-0 space-y-1">
          <div className="font-black" style={{ color: C.ink }}>
            {worn ? `Em đang đeo khung ${MASCOT_SET_BY_ID.get(worn)?.emoji} ${MASCOT_SET_BY_ID.get(worn)?.name}` : 'Ảnh đại diện của em'}
          </div>
          <p className="text-sm font-semibold" style={{ color: C.muted }}>
            Gom đủ 1 bộ linh vật bên dưới để mở khung ảnh đại diện. Khung hiện trên Bảng thi đua của lớp.
          </p>
          {worn && <button type="button" className="text-sm font-bold underline" style={{ color: C.brand }} onClick={() => void wear.run(null)} disabled={wear.busy}>Tháo khung</button>}
        </div>
      </div>
      {wear.error && <Alert>{wear.error}</Alert>}

      {MASCOT_SETS.map((set) => {
        const p = progress.get(set.id)!
        const colours = FRAME[set.id]
        return (
          <section key={set.id} className="space-y-3 rounded-2xl p-3" style={{ border: `2px solid ${p.complete ? colours.from : C.line}` }} data-testid={`set-${set.id}`} aria-label={`Bộ ${set.name}`}>
            <div className="flex items-start gap-3">
              {/* How the student would look in this frame. */}
              <span className={`shrink-0 ${p.complete ? '' : 'opacity-40 grayscale'}`}><MascotAvatar mascotId={data.avatar.mascotId} frame={set.id} size={52} /></span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-black" style={{ color: C.ink }}>{set.emoji} {set.name}</span>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums" style={{ color: p.complete ? C.mintInk : C.muted }}>{p.have}/{p.total}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full" style={{ background: C.line }} role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.have} aria-label={`${p.have} trên ${p.total} linh vật`}>
                  <div className="h-full rounded-full" style={{ width: `${(p.have / p.total) * 100}%`, background: `linear-gradient(90deg, ${colours.from}, ${colours.to})` }} />
                </div>
                {!p.complete && <p className="text-sm font-semibold" style={{ color: C.muted }}>Còn {p.total - p.have} linh vật nữa là mở khung.</p>}
                {p.complete && (worn === set.id
                  ? <span className="inline-block rounded-full px-3 py-1 text-sm font-extrabold" style={{ background: C.mintSoft, color: C.mintInk }}>✓ Đang đeo</span>
                  : <Btn size="sm" onClick={() => void wear.run(set.id)} disabled={wear.busy}>Đeo khung</Btn>)}
              </div>
            </div>
            <div className="grid max-w-2xl gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${set.mascots.length}, minmax(0, 1fr))` }}>
              {set.mascots.map((id) => {
                const m = MASCOT_BY_ID.get(id)!
                const count = owned.get(m.id) ?? 0
                return (
                  <div key={m.id} className="flex flex-col items-center rounded-2xl p-1.5 text-center sm:p-2 [&>svg]:h-auto [&>svg]:max-w-full" style={{ border: `2px solid ${count ? RARITY_COLOR[m.rarity] : C.line}`, background: C.white }} data-testid={count ? 'owned-mascot' : 'missing-mascot'}>
                    <MascotArt mascot={m} size={72} hidden={!count} />
                    <div className="text-[11px] font-extrabold leading-tight sm:text-xs" style={{ color: count ? C.ink : C.muted }}>{count ? m.name : '???'}</div>
                    <div className="text-[10px] font-bold" style={{ color: RARITY_COLOR[m.rarity] }}>{'★'.repeat(RARITY_INFO[m.rarity].stars)}{count > 1 ? ` · x${count}` : ''}</div>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </Card>
  )
}

/** Wear / take off a frame; the boxes page and every leaderboard refresh. */
function useWearFrame() {
  const qc = useQueryClient()
  const { run, busy, error } = useSubmit()
  return {
    busy, error,
    /** `onSaved` runs only once the server has accepted (run() swallows errors into `error`). */
    run: (frame: string | null, onSaved?: () => void) => run(async () => {
      await boxService.setFrame(frame)
      onSaved?.()
      await Promise.all([qc.invalidateQueries({ queryKey: ['boxes'] }), qc.invalidateQueries({ queryKey: ['leaderboard'] })])
    }),
  }
}

function HowToEarn({ odds }: { odds: BoxesData['odds'] }) {
  const pct = (x: number) => `${Math.round(x * 100)}%`
  return (
    <Card className="space-y-3">
      <h2 className="text-xl font-black" style={{ color: C.ink }}>Cách nhận hộp</h2>
      <ul className="space-y-1 font-semibold" style={{ color: C.ink }}>
        <li>🎁 <b>Hộp thường:</b> trả lời đúng hết các từ của một buổi học (từ cô dạy + sổ của em).</li>
        <li>💎 <b>Hộp hiếm:</b> học 3 ngày liền (rồi 6, 9… ngày).</li>
        <li>📝 <b>Bài tập:</b> làm xong đúng hạn mọi bài cô giao của một buổi được 1 hộp thường; 3 buổi có bài tập liền nhau đều xong đúng hạn được thêm 1 hộp hiếm.</li>
        <li>🚫 Hộp không bán và không mua được, chỉ có khi em học.</li>
      </ul>
      <table className="w-full text-left text-sm">
        <thead><tr style={{ color: C.muted }}><th className="py-1 pr-2">Tỉ lệ ra linh vật</th>{RARITIES.map((r) => <th key={r} className="px-1 py-1 text-center leading-tight" style={{ color: RARITY_COLOR[r] }}>{RARITY_INFO[r].label}</th>)}</tr></thead>
        <tbody>
          {(['common', 'rare'] as const).map((t) => (
            <tr key={t} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="py-1 font-bold" style={{ color: C.ink }}>{t === 'rare' ? 'Hộp hiếm' : 'Hộp thường'}</td>
              {RARITIES.map((r) => <td key={r} className="px-1 py-1 text-center font-semibold tabular-nums" style={{ color: C.ink }}>{pct(odds[t][r])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs" style={{ color: C.muted }}>Trong cùng một mức hiếm, linh vật em chưa có sẽ ra trước.</p>
    </Card>
  )
}

/** Opening: box wiggles → tap → server picks → burst → mascot reveal. */
function OpenDialog({ box, onClose }: { box: Box; onClose: () => void }) {
  const [result, setResult] = useState<Box | null>(box.mascotId ? box : null)
  const [burst, setBurst] = useState(false)
  const { run, busy, error } = useSubmit()
  const qc = useQueryClient()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  // Mascots owned before this box: did it finish a set?
  const before = useState(() => (qc.getQueryData<BoxesData>(['boxes'])?.collection ?? []).map((c) => c.mascotId))[0]
  const [fullSets, setFullSets] = useState<string[]>([])
  const wear = useWearFrame()
  const [wearing, setWearing] = useState(false)

  const open = () => run(async () => {
    setBurst(true)
    const [opened] = await Promise.all([boxService.open(box.id), new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 900))])
    setResult(opened)
    if (opened.mascotId) setFullSets(setsCompletedBy(before, opened.mascotId))
    await qc.invalidateQueries({ queryKey: ['boxes'] })
  })

  const mascot = result?.mascotId ? MASCOT_BY_ID.get(result.mascotId) : undefined
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(30,27,58,0.6)' }} role="dialog" aria-modal="true" aria-label="Bóc hộp">
      <div className="w-full max-w-sm space-y-4 rounded-3xl p-6 text-center" style={{ background: C.white }}>
        {!mascot ? (
          <>
            <div className="text-xl font-black" style={{ color: C.ink }}>{box.tier === 'rare' ? 'Hộp hiếm!' : 'Hộp thường'}</div>
            <div className="flex justify-center"><BoxArt tier={box.tier} size={160} className={burst ? 'box-burst' : 'box-wiggle'} /></div>
            {error && <Alert>{error}</Alert>}
            <Btn size="lg" className="w-full" onClick={() => void open()} disabled={busy} autoFocus>{busy ? 'Đang bóc...' : '✨ Bóc hộp!'}</Btn>
            <button type="button" onClick={onClose} disabled={busy} className="text-sm font-bold" style={{ color: C.muted }}>Để sau</button>
          </>
        ) : (
          <>
            <div className="text-lg font-black" style={{ color: C.ink }}>{result?.wasNew ? '🎉 Linh vật mới!' : 'Em đã có bạn này rồi!'}</div>
            <div className="mascot-reveal flex justify-center"><MascotArt mascot={mascot} size={180} /></div>
            <div className="text-2xl font-black" style={{ color: C.ink }} data-testid="revealed-name">{mascot.name}</div>
            <RarityLabel mascot={mascot} />
            <p className="text-sm italic" style={{ color: C.muted }}>{mascot.blurb}</p>
            {fullSets.map((id) => {
              const set = MASCOT_SET_BY_ID.get(id)!
              return (
                <div key={id} className="flex items-center gap-3 rounded-2xl p-3 text-left" style={{ background: C.sunSoft }} data-testid="set-complete">
                  <MascotAvatar mascotId={mascot.id} frame={id} size={64} />
                  <div className="min-w-0 space-y-1">
                    <div className="font-black" style={{ color: C.ink }}>🎉 Em gom đủ bộ {set.emoji} {set.name}!</div>
                    <p className="text-sm font-semibold" style={{ color: C.ink }}>Em mở được khung ảnh đại diện mới.</p>
                    {wearing
                      ? <span className="text-sm font-extrabold" style={{ color: C.mintInk }}>✓ Đã đeo khung</span>
                      : <Btn size="sm" disabled={wear.busy} onClick={() => void wear.run(id, () => setWearing(true))}>Đeo khung ngay</Btn>}
                  </div>
                </div>
              )
            })}
            {wear.error && <Alert>{wear.error}</Alert>}
            <Btn size="lg" className="w-full" onClick={onClose} autoFocus>Tuyệt!</Btn>
          </>
        )}
      </div>
    </div>
  )
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
