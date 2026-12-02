import { C } from '@/constants/colors'
import { dayChips, longDayLabel, relativeDayLabel, shortDayLabel, type DaySummary } from '@/business/lessonDays'

/** Lesson days as chips (newest first) + a date box to open any other day. */
export function DayPicker({
  days, selected, today, onSelect, countOf,
}: {
  days: DaySummary[]
  selected: string
  today: string
  onSelect: (date: string) => void
  /** Number shown on a chip (e.g. class words for the teacher, own words for a student). */
  countOf: (d: DaySummary) => number
}) {
  const chips = dayChips(days, selected, today)
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Ngày học">
        {chips.map((d) => {
          const active = d.date === selected
          const rel = relativeDayLabel(d.date, today)
          const n = countOf(d)
          return (
            <button
              key={d.date}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(d.date)}
              className="shrink-0 rounded-2xl px-3 py-2 text-left transition hover:brightness-[0.97]"
              style={{
                background: active ? C.brand : C.white,
                color: active ? C.white : C.ink,
                border: `2px solid ${active ? C.brand : C.line}`,
              }}
            >
              <div className="text-xs font-bold" style={{ opacity: 0.8 }}>{rel ?? shortDayLabel(d.date).split(' · ')[0]}</div>
              <div className="font-black">{shortDayLabel(d.date).split(' · ')[1]}</div>
              <div className="text-xs font-bold" style={{ opacity: 0.8 }}>{n ? `${n} từ` : 'trống'}</div>
            </button>
          )
        })}
        <label className="shrink-0 rounded-2xl px-3 py-2 text-sm font-bold" style={{ border: `2px dashed ${C.line}`, color: C.muted }}>
          <span className="block">Ngày khác</span>
          <input
            type="date"
            aria-label="Chọn ngày học khác"
            value={selected}
            onChange={(e) => { if (e.target.value) onSelect(e.target.value) }}
            className="mt-0.5 bg-transparent text-sm font-bold outline-none"
            style={{ color: C.ink }}
          />
        </label>
      </div>
      <h2 className="text-2xl font-black" style={{ color: C.ink }}>
        {longDayLabel(selected)}
        {relativeDayLabel(selected, today) && (
          <span className="ml-2 rounded-full px-2.5 py-0.5 align-middle text-sm" style={{ background: C.sunSoft, color: C.ink }}>
            {relativeDayLabel(selected, today)}
          </span>
        )}
      </h2>
    </div>
  )
}
