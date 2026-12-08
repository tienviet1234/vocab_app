import { useMemo, useState } from 'react'
import { Alert, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import type { ClassStudent } from '@/lib/services'
import { KIND_INFO, STUDENT_KINDS, vocabService, type StudentVocabKind, type VocabWord } from '@/lib/vocabService'
import { AddWordsPanel } from './AddWordsPanel'
import { DayPicker } from './DayPicker'
import { KindBadge, WordList } from './WordList'
import { useVocabDay } from './useVocabDay'
import { AccentPicker, FillDetailsButton } from './WordDetails'
import { EmojiFillButton } from './WordPicture'

/** Teacher: the class list of each lesson day + every student's notebook of that day. */
export function TeacherVocabTab({ classId, students }: { classId: string; students: ClassStudent[] }) {
  const { today, date, setDate, days, words, refresh } = useVocabDay(classId)
  const classWords = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'class'), [words.data])
  const notebook = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'student'), [words.data])

  if (days.isLoading) return <Spinner />
  if (days.isError) return <Alert>{errorMessage(days.error)}</Alert>

  return (
    <div className="space-y-5">
      <DayPicker days={days.data ?? []} selected={date} today={today} onSelect={setDate} countOf={(d) => d.classCount} />
      {words.isError && <Alert>{errorMessage(words.error)}</Alert>}

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-black" style={{ color: C.ink }}>📚 Từ của buổi học ({classWords.length})</h3>
          <AccentPicker />
        </div>
        {words.isLoading ? <Spinner /> : (
          <WordList words={classWords} canEdit={() => true} canSetPicture onChanged={refresh} emptyText="Chưa có từ nào cho buổi này. Thêm ở bên dưới." />
        )}
        {/* Teacher fill covers the class list AND the notebooks of this day. */}
        <FillDetailsButton key={`fill-${date}`} classId={classId} date={date} onDone={refresh} words={words.data ?? []} />
        <EmojiFillButton key={`emoji-${date}`} classId={classId} date={date} onDone={refresh} words={words.data ?? []} />
        {/* key: a new day starts a fresh panel — no 'Đã lưu…' message carried over from another day. */}
        <AddWordsPanel
          key={date}
          existingWords={classWords.map((w) => w.word)}
          onSave={async (items) => {
            const r = await vocabService.create({ classId, date, scope: 'class', kind: 'lesson', items })
            await refresh()
            return r
          }}
        />
      </Card>

      <NotebooksCard classId={classId} date={date} students={students} notebook={notebook} loading={words.isLoading} refresh={refresh} />
    </div>
  )
}

function NotebooksCard({ classId, date, students, notebook, loading, refresh }: {
  classId: string; date: string; students: ClassStudent[]; notebook: VocabWord[]; loading: boolean; refresh: () => Promise<unknown>
}) {
  const [filter, setFilter] = useState('')
  const [targetStudent, setTargetStudent] = useState('')
  const [kind, setKind] = useState<StudentVocabKind>('notMemorized')

  // Group by student; include students no longer in the class (their words stay visible).
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; words: VocabWord[] }>()
    for (const w of notebook) {
      const key = w.studentId ?? ''
      if (!map.has(key)) map.set(key, { name: w.studentName ?? '', words: [] })
      map.get(key)!.words.push(w)
    }
    return [...map.entries()]
      .filter(([id]) => !filter || id === filter)
      .sort((a, b) => a[1].name.localeCompare(b[1].name, 'vi'))
  }, [notebook, filter])

  const targetWords = notebook.filter((w) => w.studentId === targetStudent).map((w) => w.word)
  const selectStyle = { border: `2px solid ${C.line}`, color: C.ink, background: C.white }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-black" style={{ color: C.ink }}>📒 Sổ từ của học sinh</h3>
          <p className="text-sm" style={{ color: C.muted }}>
            {notebook.length ? `${new Set(notebook.map((w) => w.studentId)).size} em đã có ${notebook.length} từ trong sổ ngày này.` : 'Chưa em nào thêm từ vào sổ ngày này.'}
          </p>
        </div>
        {notebook.length > 0 && (
          <select aria-label="Lọc theo học sinh" value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-2xl px-3 py-2 font-semibold" style={selectStyle}>
            <option value="">Tất cả học sinh</option>
            {[...new Map(notebook.map((w) => [w.studentId!, w.studentName ?? ''])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </div>

      {loading ? <Spinner /> : groups.map(([id, g]) => (
        <section key={id} className="rounded-2xl p-3" style={{ border: `2px solid ${C.line}` }}>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="font-black" style={{ color: C.ink }}>{g.name || 'Học sinh'}</span>
            {!students.some((s) => s.id === id) && <span className="text-xs font-bold" style={{ color: C.muted }}>(đã rời lớp)</span>}
            {STUDENT_KINDS.map((k) => {
              const n = g.words.filter((w) => w.kind === k).length
              return n ? <span key={k} className="text-xs font-bold" style={{ color: C.muted }}>{KIND_INFO[k].emoji} {n}</span> : null
            })}
          </div>
          <WordList words={g.words} canEdit={() => true} canSetPicture showKind onChanged={refresh} emptyText="" />
        </section>
      ))}

      <div className="space-y-2">
        <div className="font-extrabold" style={{ color: C.ink }}>Thêm từ vào sổ của 1 em</div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Học sinh" value={targetStudent} onChange={(e) => setTargetStudent(e.target.value)} className="rounded-2xl px-3 py-2 font-semibold" style={selectStyle}>
            <option value="">— Chọn học sinh —</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Ghi vào sổ vì">
            {STUDENT_KINDS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className="rounded-xl px-3 py-2 text-sm font-bold"
                style={{ background: kind === k ? C.brandSoft : C.white, color: kind === k ? C.brand : C.muted, border: `2px solid ${kind === k ? C.brand : C.line}` }}
              >
                {KIND_INFO[k].emoji} {KIND_INFO[k].label}
              </button>
            ))}
          </div>
        </div>
        <AddWordsPanel
          key={`${date}-${targetStudent}-${kind}`}
          disabledReason={!students.length ? 'Lớp chưa có học sinh.' : !targetStudent ? 'Chọn học sinh trước.' : undefined}
          existingWords={targetWords}
          onSave={async (items) => {
            const r = await vocabService.create({ classId, date, scope: 'student', studentId: targetStudent, kind, items })
            await refresh()
            return r
          }}
        />
      </div>
      {notebook.length > 0 && <p className="text-xs" style={{ color: C.muted }}>Ký hiệu: {STUDENT_KINDS.map((k) => <span key={k} className="mr-2"><KindBadge kind={k} /></span>)}</p>}
    </Card>
  )
}
