import { useState, type FormEvent } from 'react'
import { Alert, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { useSubmit } from '@/lib/useSubmit'
import { KIND_INFO, STUDENT_KINDS, vocabService, type VocabKind, type VocabWord } from '@/lib/vocabService'
import { STATUS_INFO, type WordStatus } from '@/lib/studyService'
import { DetailsEditor, IpaLine, PosChips } from './WordDetails'
import { PictureEditor, WordPicture } from './WordPicture'

export function KindBadge({ kind, student = false }: { kind: VocabKind; student?: boolean }) {
  const info = KIND_INFO[kind]
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: C.brandSoft, color: C.brand }}>
      {info.emoji} {student ? info.studentLabel : info.label}
    </span>
  )
}

export function WordList({
  words, canEdit, showKind = false, onChanged, emptyText, statusOf, canSetPicture = false,
}: {
  words: VocabWord[]
  canEdit: (w: VocabWord) => boolean
  showKind?: boolean
  onChanged: () => Promise<unknown>
  emptyText: string
  /** Student view: learning status per word (Mới / Đang học / Đã thuộc). */
  statusOf?: (w: VocabWord) => WordStatus
  /** Teacher of the class: may set each word's picture (phase 10). */
  canSetPicture?: boolean
}) {
  if (!words.length) return <p className="py-2" style={{ color: C.muted }}>{emptyText}</p>
  // One picture column for the whole list, so words stay aligned when only some have one.
  const pictureSlot = canSetPicture || words.some((w) => w.imageUrl || w.emoji)
  return (
    <ul className="divide-y" style={{ borderColor: C.line }}>
      {words.map((w, i) => (
        <WordRow key={w.id} index={i + 1} word={w} editable={canEdit(w)} showKind={showKind} onChanged={onChanged} status={statusOf?.(w)}
          pictureSlot={pictureSlot} canSetPicture={canSetPicture} />
      ))}
    </ul>
  )
}

const TILE = 52

function WordRow({ word, index, editable, showKind, onChanged, status, pictureSlot, canSetPicture }: {
  word: VocabWord; index: number; editable: boolean; showKind: boolean; onChanged: () => Promise<unknown>; status?: WordStatus
  pictureSlot: boolean; canSetPicture: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [pictureOpen, setPictureOpen] = useState(false)
  const hasPicture = !!(word.imageUrl || word.emoji)
  const initial = () => ({ word: word.word, meaning: word.meaning, example: word.example, kind: word.kind, ipaUS: word.ipaUS, ipaUK: word.ipaUK, pos: word.pos })
  const [form, setForm] = useState(initial)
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
            <DetailsEditor idPrefix={`w-${word.id}`} value={form} onChange={(v) => setForm({ ...form, ...v })} />
          </div>
          <div className="sm:col-span-2">
            <Field label="Câu ví dụ" value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} />
          </div>
          {word.scope === 'student' && (
            <label className="space-y-1.5 sm:col-span-2">
              <span className="block text-sm font-bold" style={{ color: C.ink }}>Ghi vào sổ vì</span>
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
            <Btn kind="ghost" size="sm" onClick={() => { setEditing(false); setForm(initial()) }}>Hủy</Btn>
          </div>
        </form>
      </li>
    )
  }

  const picture = canSetPicture ? (
    <button
      type="button" onClick={() => setPictureOpen((o) => !o)} aria-expanded={pictureOpen}
      aria-label={hasPicture ? `Đổi hình của ${word.word}` : `Gắn hình cho ${word.word}`}
      className="flex shrink-0 items-center justify-center rounded-xl transition hover:brightness-[0.95]"
      style={{ width: TILE, height: TILE, background: C.bg, border: hasPicture ? 'none' : `2px dashed ${C.line}`, color: C.muted }}
    >
      {hasPicture
        ? <WordPicture emoji={word.emoji} imageUrl={word.imageUrl} size={TILE} label="" tile />
        : <span className="text-xs font-extrabold leading-tight">+ Hình</span>}
    </button>
  ) : hasPicture ? (
    <WordPicture emoji={word.emoji} imageUrl={word.imageUrl} size={TILE} label="" tile />
  ) : (
    <span aria-hidden className="shrink-0" style={{ width: TILE }} />
  )

  return (
    <li className="flex flex-wrap items-start gap-3 py-3" style={{ borderColor: C.line }}>
      <span className="mt-1 w-6 shrink-0 text-right text-sm font-bold" style={{ color: C.muted }}>{index}</span>
      {pictureSlot && picture}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {/* Long words ("photosynthesis") wrap instead of running under the buttons on a phone. */}
          <span className="min-w-0 text-lg font-black" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{word.word}</span>
          <PosChips pos={word.pos} />
          {word.meaning && <span className="font-semibold" style={{ color: C.muted }}>{word.meaning}</span>}
          {status && <span className="text-xs font-bold" style={{ color: C.muted }} title={STATUS_INFO[status].label}>{STATUS_INFO[status].dot} {STATUS_INFO[status].label}</span>}
          {word.addedByTeacher && <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: C.sunSoft, color: C.ink }}>Cô ghi</span>}
        </div>
        <IpaLine ipaUS={word.ipaUS} ipaUK={word.ipaUK} />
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
      {pictureOpen && canSetPicture && (
        <div className="basis-full"><PictureEditor word={word} onSaved={onChanged} onClose={() => setPictureOpen(false)} /></div>
      )}
    </li>
  )
}
