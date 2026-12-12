import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Btn } from '@/components/ui'
import { BOARD, C } from '@/constants/colors'
import type { HomeworkBoard } from '@/lib/homeworkService'
import { boardColumns, cellView, columnCounts, unitStatusFrom } from '@/business/homeworkView'
import { shortName, tvGrid } from '@/business/leaderboardView'
import { longDayLabel } from '@/business/lessonDays'
import { boardVars } from '@/features/points/boardParts'

/**
 * The day's homework on the classroom TV (owner's choice): only ✅ / ⬜ and short names —
 * no scores, no "late", nobody ranked. Students stay in name order. Refreshes every minute.
 */
export function HomeworkTv({ board, updatedAt, onExit }: { board: HomeworkBoard; updatedAt: number; onExit: () => void }) {
  const area = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) onExit() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExit() }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey) }
  }, [onExit])

  const { students, cells } = board
  // A "bài nhiều phần" is ONE mark: ✓ when every part is done.
  const assignments = boardColumns(board.assignments)
  const studentIds = students.map((s) => s.id)
  const cellOf = (pieceId: string, studentId: string) => cells[pieceId]?.[studentId]
  const doneOf = (colId: string, sid: string) => {
    const col = assignments.find((a) => a.id === colId)!
    const st = unitStatusFrom(col, (p) => cellOf(p.id, sid))
    return !!st && cellView(st, col.kind, false, true).tone === 'done'
  }
  const allDone = students.filter((s) => assignments.every((a) => doneOf(a.id, s.id))).length
  const gap = 14
  // Wider tiles when there are more assignments to fit in a row.
  const ratio = Math.max(1.7, 1.1 + assignments.length * 0.45)
  const grid = tvGrid(students.length, size.w, size.h, ratio, gap)
  const th = grid.tileH
  const mark = Math.min(th * 0.5, (grid.tileW - th * 0.2) / Math.max(1, assignments.length) - 6)
  const time = new Date(updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="board fixed inset-0 z-50 flex flex-col gap-[2vh] px-[2.4vw] py-[2.4vh]" style={{ background: BOARD.field, ...boardVars }} data-testid="homework-tv">
      <header className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 className="truncate font-black tracking-tight" style={{ color: C.white, fontSize: '5vh', lineHeight: 1.05 }}>📝 Bài tập · {board.className}</h1>
          <p className="font-bold" style={{ color: BOARD.soft, fontSize: '2.6vh' }}>Buổi {longDayLabel(board.date)} · cập nhật lúc {time}</p>
        </div>
        <Btn kind="ghost" onClick={onExit} style={{ background: 'transparent', color: C.white, borderColor: BOARD.line }}>✕ Thoát</Btn>
      </header>

      <div className="flex flex-wrap items-center gap-[1vw]">
        {assignments.map((a) => {
          const c = columnCounts(a, studentIds, cellOf)
          return (
            <span key={a.id} className="rounded-full px-[1.4vh] py-[0.5vh] font-extrabold" style={{ background: BOARD.fieldDeep, color: C.white, fontSize: '2.4vh', border: `0.25vh solid ${BOARD.line}` }}>
              {a.emoji} {a.label}{a.isSet ? ` (${a.parts.length} phần)` : ''} <span style={{ color: BOARD.soft }}>· {c.handedIn}/{c.students}</span>
            </span>
          )
        })}
        <span className="ml-auto rounded-full px-[1.6vh] py-[0.5vh] font-black" style={{ background: BOARD.gold, color: BOARD.fieldDeep, fontSize: '2.6vh' }}>
          🌟 {allDone}/{students.length} bạn xong hết
        </span>
      </div>

      <div ref={area} className="min-h-0 flex-1">
        {th > 0 && (
          <ol className="grid content-start" style={{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.tileW}px)`, gridAutoRows: `${th}px`, gap }} aria-label="Bài tập của các bạn">
            {students.map((s, i) => {
              const finished = assignments.every((a) => doneOf(a.id, s.id))
              return (
                <li key={s.id} className="relative flex min-w-0 flex-col justify-center rounded-[1.6vh]"
                  aria-label={`${s.name}: ${assignments.filter((a) => doneOf(a.id, s.id)).length}/${assignments.length} bài`}
                  style={{ background: C.white, padding: `${th * 0.08}px ${th * 0.12}px`, gap: th * 0.06, boxShadow: finished ? `0 0 0 ${Math.max(3, th * 0.04)}px ${BOARD.gold}` : undefined }}>
                  <div className="truncate font-extrabold" style={{ color: C.ink, fontSize: th * 0.2, lineHeight: 1.15 }} title={s.name}>{shortName(s.name)}</div>
                  <div className="flex items-center" style={{ gap: 6 }}>
                    {assignments.map((a) => {
                      const ok = doneOf(a.id, s.id)
                      return (
                        <span key={a.id} className="flex flex-col items-center justify-center rounded-[1vh] font-black"
                          title={`${a.label}: ${ok ? 'đã xong' : 'chưa xong'}`}
                          style={{
                            width: mark, height: mark, fontSize: mark * 0.42, lineHeight: 1,
                            background: ok ? BOARD.sticker : 'transparent', color: ok ? BOARD.stickerInk : C.muted,
                            border: ok ? 'none' : `${Math.max(2, mark * 0.05)}px dashed ${C.line}`,
                          }}>
                          <span aria-hidden="true">{a.emoji}</span>
                          <span aria-hidden="true" style={{ fontSize: mark * 0.3 }}>{ok ? '✓' : ''}</span>
                        </span>
                      )
                    })}
                  </div>
                  {finished && (
                    <span className="sticker-stamp absolute font-black whitespace-nowrap rounded-full"
                      style={{ top: -th * 0.12, right: -th * 0.04, background: BOARD.gold, color: BOARD.fieldDeep, fontSize: Math.max(12, th * 0.13), padding: `${th * 0.02}px ${th * 0.07}px`, ['--tilt' as string]: i % 2 ? '4deg' : '-4deg', animationDelay: `${300 + Math.min(i, 30) * 30}ms` }}>
                      🌟 Xong hết
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
  )
}
