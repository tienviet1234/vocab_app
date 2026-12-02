import { useState, type FormEvent } from 'react'
import { Alert, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { useSubmit } from '@/lib/useSubmit'
import { KIND_INFO, STUDENT_KINDS, vocabService, type VocabKind, type VocabWord } from '@/lib/vocabService'

export function KindBadge({ kind, student = false }: { kind: VocabKind; student?: boolean }) {
  const info = KIND_INFO[kind]
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: C.brandSoft, color: C.brand }}>
      {info.emoji} {student ? info.studentLabel : info.label}
    </span>
  )
}

export function WordList({
  words, canEdit, showKind = false, onChanged, emptyText,
}: {
  words: VocabWord[]
  canEdit: (w: VocabWord) => boolean
  showKind?: boolean
  onChanged: () => Promise<unknown>
  emptyText: string
}) {
  if (!words.length) return <p className="py-2" style={{ color: C.muted }}>{emptyText}</p>
  return (
    <ul className="divide-y" style={{ borderColor: C.line }}>
      {words.map((w, i) => <WordRow key={w.id} index={i + 1} word={w} editable={canEdit(w)} showKind={showKind} onChanged={onChanged} />)}
    </ul>
  )
}

function WordRow({ word, index, editable, showKind, onChanged }: {
  word: VocabWord; index: number; editable: boolean; showKind: boolean; onChanged: () => Promise<unknown>
}) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ word: word.word, meaning: word.meaning, example: word.example, kind: word.kind })
  const { run, busy, error } = useSubmit()

  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await vocabService.update(word.id, form)
      await onChanged()
      setEditing(false)
    })
  }
  const remove = () => {
    if (!window.confirm(`Xóa từ "${word.word}"${word.studentName ? ` trong sổ của ${word.studentName}` : ''}?`)) return
    void run(async () => { await vocabService.remove(word.id); await onChanged() })
  }

  if (editing) {
    return (
      <li className="py-3" style={{ borderColor: C.line }}>
        <form onSubmit={save} className="grid gap-2 sm:grid-cols-2">
          <Field label="Từ" value={form.word} onChange={(e) => setForm({ ...form, word: e.target.value })} required autoFocus />
          <Field label="Nghĩa" value={form.meaning} onChange={(e) => setForm({ ...form, meaning: e.target.value })} />
          <div className="sm:col-span-2">
            <Field label="Câu ví dụ" value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} />
          </div>
          {word.scope === 'student' && (
            <label className="space-y-1.5 sm:col-span-2">
              <span className="block text-sm font-bold" style={{ color: C.ink }}>Loại</span>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as VocabKind })}
                className="w-full rounded-2xl px-4 py-3" style={{ border: `2px solid ${C.line}`, color: C.ink }}
              >
                {STUDENT_KINDS.map((k) => <option key={k} value={k}>{KIND_INFO[k].emoji} {KIND_INFO[k].label}</option>)}
              </select>
            </label>
          )}
          {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
          <div className="flex gap-2 sm:col-span-2">
            <Btn type="submit" size="sm" disabled={busy || !form.word.trim()}>{busy ? 'Đang lưu...' : 'Lưu'}</Btn>
            <Btn kind="ghost" size="sm" onClick={() => { setEditing(false); setForm({ word: word.word, meaning: word.meaning, example: word.example, kind: word.kind }) }}>Hủy</Btn>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li className="flex items-start gap-3 py-3" style={{ borderColor: C.line }}>
      <span className="mt-1 w-6 shrink-0 text-right text-sm font-bold" style={{ color: C.muted }}>{index}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-black" style={{ color: C.ink }}>{word.word}</span>
          {word.meaning && <span className="font-semibold" style={{ color: C.muted }}>{word.meaning}</span>}
        </div>
        {word.example && <div className="text-sm italic" style={{ color: C.muted }}>“{word.example}”</div>}
        {showKind && <div className="mt-1"><KindBadge kind={word.kind} /></div>}
        {error && <div className="mt-2"><Alert>{error}</Alert></div>}
      </div>
      {editable && (
        <div className="flex shrink-0 gap-1">
          <Btn kind="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`Sửa ${word.word}`}>Sửa</Btn>
          <Btn kind="danger" size="sm" onClick={remove} disabled={busy} aria-label={`Xóa ${word.word}`}>Xóa</Btn>
        </div>
      )}
    </li>
  )
}
