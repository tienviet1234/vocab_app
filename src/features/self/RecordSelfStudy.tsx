import { C } from '@/constants/colors'
import { dateTimeLabel } from '@/business/recordView'
import { goalStatus, reviewText, type RecordSelfWork } from '@/business/selfStudyView'
import type { StudentGoals } from '@/lib/selfStudyService'
import { DayMarks, PromiseBadge } from './promiseParts'

/** Student record › "🌱 Em tự học": every goal of the period (also cancelled ones) and every self-made hand-in. */
export function RecordSelfStudy({ promise, works, today }: { promise: StudentGoals; works: RecordSelfWork[]; today: string }) {
  if (!promise.goals.length && !works.length) return <p className="font-semibold" style={{ color: C.muted }}>Em chưa tự đặt lời hứa hay tự nộp bài nào trong thời gian này.</p>
  return (
    <div className="space-y-4" data-testid="record-self-study">
      {promise.goals.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold" style={{ color: C.ink }}>🤝 Lời hứa của em ({promise.goals.length})</h3>
            <PromiseBadge streak={promise.streak} small />
            {promise.settled > 0 && <span className="text-sm font-semibold" style={{ color: C.muted }}>giữ lời {promise.kept}/{promise.settled} ngày</span>}
          </div>
          <ul className="space-y-2">
            {promise.goals.map((g) => (
              <li key={g.id} className="space-y-1.5 rounded-2xl p-3" style={{ background: C.bg }}>
                <p className="font-bold" style={{ color: C.ink }}>{g.name} <span className="text-sm font-semibold" style={{ color: C.muted }}>· {g.when} · đặt lúc {dateTimeLabel(g.createdAt)}</span></p>
                {g.kind === 'dailyWords' && g.days.length > 0 && <DayMarks goal={g} small />}
                <p className="text-sm font-semibold" style={{ color: C.ink }}>{goalStatus(g, today).text}{g.stoppedOn && g.state !== 'cancelled' ? `, em dừng ngày ${g.stoppedOn.slice(8, 10)}/${g.stoppedOn.slice(5, 7)}` : ''}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {works.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-extrabold" style={{ color: C.ink }}>📤 Bài em tự nộp ({works.length})</h3>
          <ul className="space-y-2">
            {works.map((w) => (
              <li key={w.id} className="space-y-1 rounded-2xl p-3" style={{ background: C.bg }}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-bold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{w.title}{w.photos > 0 && ` · ${w.photos} ảnh`}{w.photosDeletedAt && ' (đã xóa)'}</span>
                  <span className="text-sm font-semibold" style={{ color: C.muted }}>nộp {dateTimeLabel(w.submittedAt)} · {reviewText(w)}</span>
                </div>
                {w.text && <p className="text-sm whitespace-pre-wrap" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{w.text}</p>}
                {w.comment && <p className="text-sm font-semibold" style={{ color: C.ink }}>💬 {w.comment}</p>}
                {w.reviewHistory.map((h, i) => (
                  <p key={i} className="text-sm" style={{ color: C.muted }}>Trước khi sửa ({dateTimeLabel(h.reviewedAt)}): {h.score === null ? 'chỉ xem' : `${String(h.score).replace('.', ',')} điểm`}{h.comment && ` “${h.comment}”`}</p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
