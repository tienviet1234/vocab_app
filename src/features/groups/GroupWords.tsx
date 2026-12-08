import { C } from '@/constants/colors'
import { shortDayLabel } from '@/business/lessonDays'
import type { GroupWord } from '@/lib/groupService'
import { IpaLine, PosChips } from '@/features/vocab/WordDetails'
import { WordPicture } from '@/features/vocab/WordPicture'

/** Words of one group — shared by the student's page and the teacher's read-only view. */
export function GroupWords({ words, onRemove, busy, emptyText }: {
  words: GroupWord[]; onRemove?: (w: GroupWord) => void; busy?: boolean; emptyText: string
}) {
  if (!words.length) return <p className="py-3 text-sm" style={{ color: C.muted }}>{emptyText}</p>
  return (
    <ul className="divide-y" style={{ borderColor: C.line }}>
      {words.map((w) => (
        <li key={w.id} className="flex items-start gap-3 py-2" style={{ borderColor: C.line }}>
          <WordPicture emoji={w.emoji} imageUrl={w.imageUrl} size={44} label="" tile />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-black" style={{ color: C.ink }}>{w.word}</span>
              <PosChips pos={w.pos} />
              {w.meaning && <span className="font-semibold" style={{ color: C.muted }}>{w.meaning}</span>}
              <span className="text-xs font-bold" style={{ color: C.muted }}>· {shortDayLabel(w.date)}{w.scope === 'student' ? ' · sổ riêng' : ''}</span>
            </div>
            <IpaLine ipaUS={w.ipaUS} ipaUK={w.ipaUK} />
          </div>
          {onRemove && (
            <button type="button" disabled={busy} onClick={() => onRemove(w)} aria-label={`Bỏ ${w.word} khỏi nhóm`}
              className="shrink-0 rounded-xl px-2 py-1 text-sm font-bold" style={{ color: C.danger, border: `2px solid ${C.dangerSoft}` }}>
              Bỏ ra
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
