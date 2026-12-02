import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { classService } from '@/lib/services'
import { KIND_INFO, STUDENT_KINDS, vocabService, type StudentVocabKind } from '@/lib/vocabService'
import { AddWordsPanel } from '@/features/vocab/AddWordsPanel'
import { DayPicker } from '@/features/vocab/DayPicker'
import { WordList } from '@/features/vocab/WordList'
import { useVocabDay } from '@/features/vocab/useVocabDay'

/** Student: the teacher's words of each lesson day + their own notebook. */
export function StudentClassPage() {
  const { id = '' } = useParams()
  const cls = useQuery({ queryKey: ['class', id], queryFn: () => classService.getForStudent(id) })
  const { today, date, setDate, days, words, refresh } = useVocabDay(id)
  const [kind, setKind] = useState<StudentVocabKind>('assigned')
  const classWords = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'class'), [words.data])
  const mine = useMemo(() => (words.data ?? []).filter((w) => w.scope === 'student'), [words.data])

  if (cls.isLoading || days.isLoading) return <Spinner />
  if (cls.isError) return <Alert>{errorMessage(cls.error, 'Không mở được lớp này.')}</Alert>
  if (days.isError) return <Alert>{errorMessage(days.error)}</Alert>

  return (
    <div className="space-y-5">
      <div>
        <Link to="/app" className="text-sm font-bold" style={{ color: C.muted }}>← Trang chủ</Link>
        <h1 className="text-3xl font-black" style={{ color: C.ink }}>{cls.data?.name}</h1>
        <p className="font-semibold" style={{ color: C.muted }}>{cls.data?.teacherName}</p>
      </div>

      <DayPicker days={days.data ?? []} selected={date} today={today} onSelect={setDate} countOf={(d) => d.classCount + d.notebookCount} />
      {words.isError && <Alert>{errorMessage(words.error)}</Alert>}

      <Card className="space-y-2">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>📚 Từ cô dạy ({classWords.length})</h2>
        {words.isLoading ? <Spinner /> : (
          <WordList words={classWords} canEdit={() => false} onChanged={refresh} emptyText="Cô chưa đưa từ của buổi này lên." />
        )}
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-xl font-black" style={{ color: C.ink }}>📒 Sổ từ của em ({mine.length})</h2>
          <p className="text-sm" style={{ color: C.muted }}>Ghi lại những từ em cần học thêm của buổi này.</p>
        </div>
        {STUDENT_KINDS.map((k) => {
          const list = mine.filter((w) => w.kind === k)
          if (!list.length) return null
          return (
            <section key={k}>
              <h3 className="font-extrabold" style={{ color: C.brand }}>{KIND_INFO[k].emoji} {KIND_INFO[k].studentLabel} ({list.length})</h3>
              <WordList words={list} canEdit={() => true} onChanged={refresh} emptyText="" />
            </section>
          )
        })}

        <div className="space-y-2">
          <div className="font-extrabold" style={{ color: C.ink }}>Em muốn thêm từ loại nào?</div>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Loại từ">
            {STUDENT_KINDS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className="rounded-2xl px-3 py-3 text-left font-extrabold transition"
                style={{ background: kind === k ? C.brandSoft : C.white, color: kind === k ? C.brand : C.ink, border: `2px solid ${kind === k ? C.brand : C.line}` }}
              >
                <span className="mr-1 text-xl">{KIND_INFO[k].emoji}</span>{KIND_INFO[k].studentLabel}
              </button>
            ))}
          </div>
          <AddWordsPanel
            key={date}
            existingWords={mine.map((w) => w.word)}
            onSave={async (items) => {
              const r = await vocabService.create({ classId: id, date, scope: 'student', kind, items })
              await refresh()
              return r
            }}
          />
        </div>
      </Card>
    </div>
  )
}
