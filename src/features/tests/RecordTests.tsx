import { C } from '@/constants/colors'
import type { StudentRecord } from '@/lib/recordService'
import { dateTimeLabel } from '@/business/recordView'
import { STATUS_TONE, durationText, scoreText, statusLabel } from '@/business/testView'
import { TEST_KIND_LABEL } from '../../../server/src/utils/testRules'
import { Chip } from './TestsTab'

/** Record page: each timed test of the period with the student's score and every answer. */
export function RecordTests({ tests }: { tests: StudentRecord['tests'] }) {
  return (
    <ul className="space-y-2" data-testid="record-tests">
      {tests.map((t) => {
        const a = t.attempt
        return (
          <li key={t.id} className="space-y-2 rounded-2xl p-3" style={{ background: C.bg }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</div>
                <div className="text-sm font-semibold" style={{ color: C.muted }}>
                  {t.questionCount} câu · {t.minutes} phút · {dateTimeLabel(t.opensAt)} → {dateTimeLabel(t.closesAt)}{t.closedEarlyAt ? ' (cô đóng sớm)' : ''}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {a ? <Chip tone={STATUS_TONE[a.status]}>{statusLabel(a.status)}</Chip>
                  : <Chip tone={t.state === 'closed' ? 'bad' : 'muted'}>{t.state === 'closed' ? 'Không làm' : 'Chưa làm'}</Chip>}
                {a?.score != null && <span className="text-xl font-black tabular-nums" style={{ color: C.ink }}>{scoreText(a.score)}<span className="text-sm" style={{ color: C.muted }}>/10</span></span>}
              </div>
            </div>
            {a && (
              <details>
                <summary className="cursor-pointer text-sm font-extrabold" style={{ color: C.brand }}>
                  Đúng {a.correct}/{a.total} · bắt đầu {dateTimeLabel(a.startedAt)} · làm {durationText(a.seconds)} — xem từng câu
                </summary>
                <ol className="mt-2 space-y-1">
                  {a.questions.map((q, i) => (
                    <li key={i} className="flex flex-wrap items-baseline gap-x-2 rounded-xl px-3 py-1 text-sm" style={{ background: q.given == null ? C.white : q.correct ? C.mintSoft : C.coralSoft }}>
                      <b className="tabular-nums" style={{ color: C.muted }}>{i + 1}.</b>
                      <span style={{ color: C.muted }}>{TEST_KIND_LABEL[q.kind]}:</span>
                      <b style={{ color: C.ink }}>{q.kind === 'wordToMeaning' ? q.word : q.meaning}</b>
                      <span style={{ color: C.ink }}>→ em: {q.given == null ? <i>bỏ trống</i> : `“${q.given}”`}</span>
                      {!q.correct && <span style={{ color: C.muted }}>(đúng: {q.right})</span>}
                      {q.answeredAt && <span className="ml-auto tabular-nums" style={{ color: C.muted }}>{dateTimeLabel(q.answeredAt)} · {q.seconds}s</span>}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </li>
        )
      })}
    </ul>
  )
}
