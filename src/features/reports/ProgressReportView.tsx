import type { ReactNode } from 'react'
import { BOARD, C } from '@/constants/colors'
import { MascotAvatar } from '@/features/points/boardParts'
import { TONE } from '@/features/homework/homeworkStyles'
import { formatStars } from '@/business/leaderboardView'
import { shortDayLabel } from '@/business/lessonDays'
import { formatScore } from '@/business/homeworkView'
import { HW_STATE, TEST_STATE, accuracyText, homeworkSummary, periodLabel, starBars, testsSummary } from '@/business/reportView'
import type { ReportData } from '../../../server/src/utils/reportRules'
import { inCenterZone, sessionTimeLabel } from '../../../server/src/utils/recordRules'

/**
 * The parents' "Phiếu tiến độ" page — the SAME component on the teacher's preview and on
 * the parent's phone, so what she checks is exactly what is sent. Only the parts in `data`
 * are drawn (the others were never sent). No ranking, no other children.
 */
export function ProgressReportView({ data, footer }: { data: ReportData; footer?: ReactNode }) {
  const { child, stars, words, studyLog, homework, tests, grades, collection } = data
  return (
    <article className="space-y-4" data-testid="progress-report">
      <header className="flex items-center gap-4 rounded-2xl p-4 sm:p-5" style={{ background: BOARD.field }}>
        {child.mascotId ? (
          <span className="shrink-0 rounded-full p-1" style={{ background: C.white }}>
            <MascotAvatar mascotId={child.mascotId} size={76} frame={child.frame} />
          </span>
        ) : (
          // No mascot opened yet: the child's initial, not a grey "?" silhouette.
          <span className="flex h-[84px] w-[84px] shrink-0 items-center justify-center rounded-full text-4xl font-black" style={{ background: C.sun, color: BOARD.fieldDeep }} aria-hidden="true">
            {child.name.trim().split(/\s+/).pop()?.[0]?.toUpperCase() ?? '★'}
          </span>
        )}
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl" style={{ color: C.white, overflowWrap: 'anywhere' }}>
            Phiếu tiến độ của {child.name}
          </h1>
          <p className="font-bold" style={{ color: BOARD.soft }}>{data.className}{data.teacherName ? ` · ${data.teacherName}` : ''}</p>
          <p className="inline-block rounded-full px-3 py-0.5 text-sm font-extrabold" style={{ background: BOARD.fieldDeep, color: BOARD.gold }}>
            📅 {periodLabel(data.period)}
          </p>
        </div>
      </header>

      {data.note && (
        <section className="space-y-1 rounded-2xl p-4" style={{ background: C.sunSoft }} aria-label="Lời nhắn của cô">
          <h2 className="font-black" style={{ color: C.ink }}>💬 Lời nhắn của cô</h2>
          <p className="whitespace-pre-wrap font-semibold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{data.note}</p>
        </section>
      )}

      {stars && (
        <Section title="⭐ Điểm sao" testId="report-stars">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>
            <span className="text-3xl font-black tabular-nums" style={{ color: BOARD.goldDeep }}>{formatStars(stars.inPeriod)}</span> sao trong {data.period.days} ngày
          </p>
          <StarStrip byDay={stars.byDay} />
          <p className="text-sm font-bold" style={{ color: C.muted }}>
            Có học {stars.activeDays}/{data.period.days} ngày · Tổng từ trước tới nay: {formatStars(stars.total)} ⭐
          </p>
        </Section>
      )}

      {words && (
        <Section title="📚 Từ vựng" testId="report-words">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>
            Đã thuộc <span className="text-3xl font-black tabular-nums" style={{ color: C.mintInk }}>{words.mastered}</span> / {words.total} từ của lớp
          </p>
          <div className="h-3 overflow-hidden rounded-full" style={{ background: C.bg }} role="img" aria-label={`Đã thuộc ${words.mastered} trên ${words.total} từ`}>
            <div className="h-full rounded-full" style={{ width: `${words.total ? Math.round((words.mastered / words.total) * 100) : 0}%`, background: C.mint }} />
          </div>
          <ul className="grid grid-cols-3 gap-2 text-center">
            <Fact label="Đang học" value={String(words.learning)} />
            <Fact label="Ngày có học" value={`${words.studyDays}/${data.period.days}`} />
            <Fact label="Trả lời đúng" value={accuracyText(words.accuracy)} />
          </ul>
          {words.minutes > 0 && <p className="text-sm font-bold" style={{ color: C.muted }}>Thời gian học trong app: khoảng {words.minutes} phút.</p>}
        </Section>
      )}

      {studyLog && (
        <Section title="🕒 Nhật ký học" testId="report-study-log">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>
            <span className="text-3xl font-black tabular-nums" style={{ color: C.brand }}>{studyLog.sessions}</span> buổi tự học · khoảng {studyLog.minutes} phút · {studyLog.studyDays}/{data.period.days} ngày
          </p>
          {studyLog.items.length ? (
            <ul className="divide-y" style={{ borderColor: C.line }}>
              {studyLog.items.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 tabular-nums" style={{ borderColor: C.line }}>
                  <span className="font-extrabold" style={{ color: C.ink }}>
                    {shortDayLabel(inCenterZone(s.start).day)} <span style={{ color: C.muted }}>· {sessionTimeLabel(s)}</span>
                  </span>
                  <span className="text-sm font-bold" style={{ color: C.muted }}>
                    {Math.max(1, Math.round(s.minutes))} phút · {s.answers} câu · đúng {s.correct}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-semibold" style={{ color: C.muted }}>Trong thời gian này em chưa học trong app.</p>
          )}
        </Section>
      )}

      {homework && (
        <Section title="📝 Bài tập" testId="report-homework">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>{homeworkSummary(homework.counts).text}</p>
          {homework.items.length > 0 ? (
            <ul className="divide-y" style={{ borderColor: C.line }}>
              {homework.items.map((h, i) => {
                const st = HW_STATE[h.state]
                return (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2" style={{ borderColor: C.line }}>
                    <span className="min-w-0">
                      <span className="block font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{h.name}</span>
                      <span className="block text-sm font-semibold" style={{ color: C.muted }}>Buổi {shortDayLabel(h.date)}</span>
                    </span>
                    <span className="rounded-full px-2.5 py-0.5 text-sm font-extrabold whitespace-nowrap" style={TONE[st.tone]}>{st.icon} {st.label}</span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="font-semibold" style={{ color: C.muted }}>Trong thời gian này cô chưa giao bài tập.</p>
          )}
        </Section>
      )}

      {tests && (
        <Section title="⏱️ Bài kiểm tra" testId="report-tests">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>{testsSummary(tests.items)}</p>
          {tests.items.length > 0 ? (
            <ul className="divide-y" style={{ borderColor: C.line }}>
              {tests.items.map((t, i) => {
                const st = TEST_STATE[t.state]
                return (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2" style={{ borderColor: C.line }}>
                    <span className="min-w-0">
                      <span className="block font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</span>
                      <span className="block text-sm font-semibold" style={{ color: C.muted }}>{t.questionCount} câu{t.correct != null && t.total ? ` · đúng ${t.correct}/${t.total}` : ''}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {t.score != null && <span className="text-xl font-black tabular-nums" style={{ color: C.brand }}>{formatScore(t.score)}<span className="text-sm" style={{ color: C.muted }}>/10</span></span>}
                      <span className="rounded-full px-2.5 py-0.5 text-sm font-extrabold whitespace-nowrap" style={TONE[st.tone]}>{st.icon} {st.label}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="font-semibold" style={{ color: C.muted }}>Trong thời gian này lớp chưa có bài kiểm tra.</p>
          )}
        </Section>
      )}

      {grades && (
        <Section title="✍️ Điểm & nhận xét của cô" testId="report-grades">
          {grades.items.length ? (
            <ul className="space-y-2">
              {grades.items.map((g, i) => (
                <li key={i} className="flex items-start gap-3 rounded-2xl p-3" style={{ background: C.bg }}>
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-black tabular-nums" style={{ background: C.white, color: C.brand }}>
                    {formatScore(g.score)}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{g.name} · <span style={{ color: C.muted }}>buổi {shortDayLabel(g.date)}</span></span>
                    {g.comment && <span className="block whitespace-pre-wrap font-semibold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>“{g.comment}”</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-semibold" style={{ color: C.muted }}>Chưa có bài nào được chấm trong thời gian này.</p>
          )}
        </Section>
      )}

      {collection && (
        <Section title="🎁 Bộ sưu tập linh vật" testId="report-collection">
          <p className="text-lg font-extrabold" style={{ color: C.ink }}>
            Đã mở <span className="text-3xl font-black tabular-nums" style={{ color: C.brand }}>{collection.mascots}</span> / {collection.ofTotal} linh vật
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {collection.sets.map((s) => (
              <li key={s.id} className="space-y-1 rounded-2xl p-3" style={{ background: s.complete ? C.mintSoft : C.bg }}>
                <span className="flex items-center justify-between gap-2 font-extrabold" style={{ color: s.complete ? C.mintInk : C.ink }}>
                  <span>{s.emoji} {s.name}</span>
                  <span className="tabular-nums">{s.complete ? '✓ Đủ bộ' : `${s.have}/${s.total}`}</span>
                </span>
                <span className="block h-2 overflow-hidden rounded-full" style={{ background: C.white }}>
                  <span className="block h-full rounded-full" style={{ width: `${Math.round((s.have / s.total) * 100)}%`, background: s.complete ? C.mint : C.brand }} />
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm font-bold" style={{ color: C.muted }}>Linh vật chỉ có được nhờ học, không mua bằng tiền.</p>
        </Section>
      )}

      {footer}
    </article>
  )
}

function Section({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl p-4 sm:p-5" style={{ background: C.white, border: `2px solid ${C.line}` }} data-testid={testId}>
      <h2 className="text-lg font-black" style={{ color: C.ink }}>{title}</h2>
      {children}
    </section>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <li className="rounded-2xl px-2 py-2" style={{ background: C.bg }}>
      <span className="block text-xl font-black tabular-nums" style={{ color: C.ink }}>{value}</span>
      <span className="block text-xs font-bold" style={{ color: C.muted }}>{label}</span>
    </li>
  )
}

/** ⭐ per day as gold bars; 7 days are labelled each, longer periods only at the ends. */
function StarStrip({ byDay }: { byDay: { day: string; points: number }[] }) {
  const heights = starBars(byDay)
  const labelEach = byDay.length <= 7
  return (
    <figure className="space-y-1" aria-label="Sao từng ngày">
      <div className="flex h-24 items-end gap-1 rounded-2xl px-2 pt-2" style={{ background: C.bg }}>
        {byDay.map((d, i) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${shortDayLabel(d.day)}: ${d.points} ⭐`}>
            {labelEach && d.points > 0 && <span className="text-[11px] font-black tabular-nums" style={{ color: BOARD.goldDeep }}>{d.points}</span>}
            <div className="w-full max-w-8 rounded-t-lg" style={{ height: `${Math.max(4, heights[i] * 70)}%`, background: d.points ? C.sun : C.line }} />
          </div>
        ))}
      </div>
      <figcaption className="flex justify-between gap-1 px-2 text-[11px] font-bold" style={{ color: C.muted }}>
        {labelEach
          ? byDay.map((d) => <span key={d.day} className="min-w-0 flex-1 text-center">{shortDayLabel(d.day).split(' · ')[0]}</span>)
          : <><span>{shortDayLabel(byDay[0].day)}</span><span>{shortDayLabel(byDay[byDay.length - 1].day)}</span></>}
      </figcaption>
    </figure>
  )
}
