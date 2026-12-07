import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Alert, Btn, Field } from '@/components/ui'
import { C } from '@/constants/colors'
import { useSubmit } from '@/lib/useSubmit'
import { readSpreadsheet, SPREADSHEET_ACCEPT, type SheetData } from '@/lib/excelFile'
import { dictionaryService, saveSummary, type NewItem, type SaveResult } from '@/lib/vocabService'
import {
  itemsToSave, markDuplicates, MAX_ITEMS_PER_SAVE, parsePastedText, parseTableRows, type ParsedRow,
} from '@/business/vocabImport'
import { applyLookups, wordsToLookUp, type DetailsEdit, type DetailsRow } from '@/business/wordDetails'
import { lookupKey } from '../../../server/src/utils/dictionaryRules'
import { DetailsEditor, IpaLine, PosChips, type DetailsValue } from './WordDetails'
import { useDictionaryEntries } from './useDictionary'

type Mode = 'type' | 'paste' | 'file'
type Items = NewItem[]

/**
 * Add words to ONE list in three ways: type one by one, paste many lines (also
 * straight from Excel / Google Sheets), or upload a spreadsheet. Pasted/uploaded
 * rows are previewed first, with every row that will NOT be saved marked and why.
 */
export function AddWordsPanel({ existingWords, onSave, disabledReason }: {
  existingWords: string[]
  onSave: (items: Items) => Promise<SaveResult>
  /** When set, the panel shows this instead of the inputs (e.g. "chọn học sinh trước"). */
  disabledReason?: string
}) {
  const [mode, setMode] = useState<Mode>('type')
  const [result, setResult] = useState<string | null>(null)
  const tabs: { key: Mode; label: string }[] = [
    { key: 'type', label: '⌨️ Gõ từng từ' },
    { key: 'paste', label: '📋 Dán nhiều từ' },
    { key: 'file', label: '📄 Tải file Excel' },
  ]
  const saved = (r: SaveResult) => setResult(saveSummary(r))

  return (
    <div className="space-y-3 rounded-2xl p-4" style={{ background: C.bg }}>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cách thêm từ">
        {tabs.map((t) => (
          <button
            key={t.key} type="button" role="tab" aria-selected={mode === t.key}
            onClick={() => { setMode(t.key); setResult(null) }}
            className="rounded-xl px-3 py-1.5 text-sm font-extrabold"
            style={{ background: mode === t.key ? C.brand : C.white, color: mode === t.key ? C.white : C.ink, border: `2px solid ${mode === t.key ? C.brand : C.line}` }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {disabledReason ? (
        <Alert kind="info">{disabledReason}</Alert>
      ) : mode === 'type' ? (
        <TypeOne existingWords={existingWords} onSave={onSave} onSaved={saved} />
      ) : mode === 'paste' ? (
        <PasteMany existingWords={existingWords} onSave={onSave} onSaved={saved} />
      ) : (
        <UploadFile existingWords={existingWords} onSave={onSave} onSaved={saved} />
      )}
      {result && <Alert kind="success">{result}</Alert>}
    </div>
  )
}

interface ModeProps { existingWords: string[]; onSave: (items: Items) => Promise<SaveResult>; onSaved: (r: SaveResult) => void }

const EMPTY_DETAILS: DetailsValue = { ipaUS: '', ipaUK: '', pos: [] }
type TypedForm = { word: string; meaning: string; example: string }
const sameForm = (a: TypedForm, b: TypedForm) => a.word === b.word && a.meaning === b.meaning && a.example === b.example

function TypeOne({ existingWords, onSave, onSaved }: ModeProps) {
  const [form, setForm] = useState({ word: '', meaning: '', example: '' })
  const [details, setDetails] = useState<DetailsValue>(EMPTY_DETAILS)
  /** Which word `details` belongs to ('' = none yet). */
  const [detailsFor, setDetailsFor] = useState('')
  /** Which word the teacher edited the details of: a manual edit belongs to ONE word, never carries over. */
  const [touchedFor, setTouchedFor] = useState('')
  /** The word whose lookup failed (offline / server busy) — then the server fills on save. */
  const [failedFor, setFailedFor] = useState('')
  const wordRef = useRef<HTMLInputElement>(null)
  // The form as typed right now — read after the save resolves (state in the closure is stale).
  const formRef = useRef(form)
  formRef.current = form
  const { run, busy, error, setError } = useSubmit()
  const typedWord = parsePastedText(form.word)[0]?.word ?? ''
  const typedKey = lookupKey(typedWord)
  const touched = !!typedKey && touchedFor === typedKey
  // Details of ANOTHER word (e.g. the one still being saved) are never shown or sent for this one.
  const shownDetails = touched || detailsFor === typedKey ? details : EMPTY_DETAILS

  // Look the word up ~0.5 s after typing stops — unless the teacher already edited the details.
  useEffect(() => {
    const key = lookupKey(typedWord)
    if (!key || touched || key === detailsFor) return
    let alive = true
    const t = setTimeout(() => {
      dictionaryService.lookup([typedWord]).then(([e]) => {
        if (!alive || !e) return
        setDetails({ ipaUS: e.us, ipaUK: e.uk, pos: e.pos })
        setDetailsFor(key)
      }).catch(() => { if (alive) setFailedFor(key) })
    }, 500)
    return () => { alive = false; clearTimeout(t) }
  }, [typedWord, touched, detailsFor])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const [row] = markDuplicates(parsePastedText(form.word), existingWords)
    const word = row?.word ?? ''
    if (!word) return
    if (row.problem) { setError(`"${word}": ${row.problem}`); return }
    // Details known for THIS word (looked up or edited) are sent; otherwise the server fills them.
    const known = touched || detailsFor === typedKey
    const written = { ...(row.ipaUS !== undefined ? { ipaUS: row.ipaUS, ipaUK: row.ipaUK } : {}), ...(row.pos ? { pos: row.pos } : {}) }
    const sent = form
    void run(async () => {
      onSaved(await onSave([{ word, meaning: form.meaning.trim() || row.meaning, example: form.example.trim(), ...(known ? shownDetails : written) }]))
      // Clear only what was saved: the next word may already be typed while this one was on its way.
      if (!sameForm(formRef.current, sent)) return
      setForm({ word: '', meaning: '', example: '' })
      setDetails(EMPTY_DETAILS)
      setDetailsFor('')
      setTouchedFor('')
      wordRef.current?.focus()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field ref={wordRef} label="Từ tiếng Anh" placeholder="apple" value={form.word} onChange={(e) => setForm({ ...form, word: e.target.value })} autoCapitalize="none" required />
      <Field label="Nghĩa" placeholder="quả táo" value={form.meaning} onChange={(e) => setForm({ ...form, meaning: e.target.value })} />
      <Btn type="submit" disabled={busy || !form.word.trim()}>{busy ? 'Đang lưu...' : 'Thêm'}</Btn>
      <div className="sm:col-span-3">
        <Field label="Câu ví dụ (không bắt buộc)" placeholder="I eat an apple every day." value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} />
      </div>
      {typedWord && (
        <div className="sm:col-span-3">
          <DetailsEditor idPrefix="new" value={shownDetails} onChange={(v) => { setDetails(v); setTouchedFor(typedKey) }} />
          <p className="mt-1 text-xs" style={{ color: C.muted }}>
            {touched ? 'Đã sửa tay — sẽ lưu đúng như trên.'
              : failedFor === typedKey && detailsFor !== typedKey ? 'Chưa tra được từ điển — khi lưu, máy chủ sẽ tự điền.'
                : detailsFor !== typedKey ? 'Đang tra từ điển…'
                : details.ipaUS || details.ipaUK || details.pos.length ? 'App tự điền từ từ điển — kiểm tra lại nhé.'
                  : 'Từ điển của app không có từ này — gõ tay nếu cần.'}
          </p>
        </div>
      )}
      {error && <div className="sm:col-span-3"><Alert>{error}</Alert></div>}
    </form>
  )
}

function PasteMany({ existingWords, onSave, onSaved }: ModeProps) {
  const [text, setText] = useState('')
  const rows = useMemo(() => markDuplicates(parsePastedText(text), existingWords), [text, existingWords])
  return (
    <div className="space-y-3">
      <label className="block space-y-1.5">
        <span className="block text-sm font-bold" style={{ color: C.ink }}>Mỗi dòng 1 từ</span>
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={6}
          placeholder={'apple - quả táo\nbanana: quả chuối\n1. run (v) = chạy\n\nHoặc chép thẳng các cột Từ | Nghĩa | Ví dụ từ Excel / Google Sheets rồi dán vào đây.'}
          className="w-full rounded-2xl px-4 py-3 font-mono text-sm outline-none" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}
        />
      </label>
      <Preview rows={rows} onSave={onSave} onSaved={(r) => { onSaved(r); setText('') }} />
    </div>
  )
}

function UploadFile({ existingWords, onSave, onSaved }: ModeProps) {
  const [sheets, setSheets] = useState<SheetData[] | null>(null)
  const [sheetIndex, setSheetIndex] = useState(0)
  const [fileName, setFileName] = useState('')
  const [inputKey, setInputKey] = useState(0)
  const { run, busy, error } = useSubmit()
  const rows = useMemo(
    () => (sheets ? markDuplicates(parseTableRows(sheets[sheetIndex]?.rows ?? []), existingWords) : []),
    [sheets, sheetIndex, existingWords],
  )

  const pick = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      setSheets(null)
      setFileName(file.name)
      const read = await readSpreadsheet(file)
      setSheetIndex(Math.max(0, read.findIndex((s) => s.rows.length > 0)))
      setSheets(read)
    })
  }
  const reset = () => { setSheets(null); setFileName(''); setInputKey((k) => k + 1) }

  return (
    <div className="space-y-3">
      <p className="text-sm" style={{ color: C.muted }}>
        File có cột <b>Từ</b> và <b>Nghĩa</b> (có thể thêm cột <b>Ví dụ</b>). Không có dòng tiêu đề thì cột 1 là từ, cột 2 là nghĩa. File chỉ được đọc trên máy này.
      </p>
      <input
        key={inputKey} type="file" accept={SPREADSHEET_ACCEPT} aria-label="Chọn file Excel"
        onChange={(e) => pick(e.target.files?.[0])}
        className="block w-full text-sm font-semibold file:mr-3 file:rounded-xl file:border-0 file:px-4 file:py-2 file:font-extrabold"
        style={{ color: C.ink }}
      />
      {busy && <p className="text-sm font-semibold" style={{ color: C.muted }}>Đang đọc {fileName}...</p>}
      {error && <Alert>{error}</Alert>}
      {sheets && sheets.length > 1 && (
        <label className="block space-y-1">
          <span className="text-sm font-bold" style={{ color: C.ink }}>Trang tính</span>
          <select value={sheetIndex} onChange={(e) => setSheetIndex(Number(e.target.value))} className="w-full rounded-2xl px-4 py-2.5" style={{ border: `2px solid ${C.line}` }}>
            {sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({s.rows.length} dòng)</option>)}
          </select>
        </label>
      )}
      {sheets && <Preview rows={rows} onSave={onSave} onSaved={(r) => { onSaved(r); reset() }} source={fileName} />}
    </div>
  )
}

function Preview({ rows, onSave, onSaved, source }: {
  rows: ParsedRow[]; onSave: (items: Items) => Promise<SaveResult>; onSaved: (r: SaveResult) => void; source?: string
}) {
  const { run, busy, error } = useSubmit()
  const [edits, setEdits] = useState<Map<number, DetailsEdit>>(new Map())
  const [editing, setEditing] = useState<number | null>(null)
  // Edits are per source line: when the pasted CONTENT changes, lines move — start over.
  // (Not on every new `rows` array: the parent re-renders, e.g. on refetch, without any change.)
  const signature = rows.map((r) => `${r.line}:${r.word}`).join('\n')
  useEffect(() => { setEdits(new Map()); setEditing(null) }, [signature])
  const lookupWords = useMemo(() => wordsToLookUp(rows), [rows])
  const dict = useDictionaryEntries(lookupWords)
  const shown = useMemo(() => applyLookups(rows, dict.entries, edits), [rows, dict.entries, edits])
  // Rows still waiting for the dictionary are sent without details → the server fills them.
  const items = itemsToSave(shown)
  const skipped = rows.length - items.length
  const tooMany = items.length > MAX_ITEMS_PER_SAVE
  const setEdit = (line: number, v: DetailsEdit) => setEdits((m) => new Map(m).set(line, v))
  if (!rows.length) return source ? <Alert kind="info">Không thấy từ nào trong {source}.</Alert> : null

  return (
    <div className="space-y-3">
      <div className="max-h-80 overflow-auto rounded-2xl" style={{ border: `2px solid ${C.line}`, background: C.white }}>
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0" style={{ background: C.white }}>
            <tr style={{ color: C.muted }}>
              <th className="px-3 py-2 font-bold">Dòng</th>
              <th className="px-3 py-2 font-bold">Từ</th>
              <th className="px-3 py-2 font-bold">Phiên âm · Loại từ</th>
              <th className="px-3 py-2 font-bold">Nghĩa</th>
              <th className="px-3 py-2 font-bold">Ví dụ</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <PreviewRow key={r.line} row={r} editing={editing === r.line} onEdit={() => setEditing(editing === r.line ? null : r.line)}
                onChange={(v) => setEdit(r.line, v)} waiting={dict.loading && r.ipaUS === undefined && !r.problem} />
            ))}
          </tbody>
        </table>
      </div>
      {tooMany && <Alert>Mỗi lần lưu tối đa {MAX_ITEMS_PER_SAVE} từ. Hãy chia thành nhiều lần.</Alert>}
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        <Btn
          disabled={busy || !items.length || tooMany}
          onClick={() => run(async () => onSaved(await onSave(items)))}
        >
          {busy ? 'Đang lưu...' : `Lưu ${items.length} từ`}
        </Btn>
        {skipped > 0 && <span className="text-sm font-bold" style={{ color: C.danger }}>{skipped} dòng sẽ không lưu (tô đỏ).</span>}
      </div>
      <p className="text-xs" style={{ color: C.muted }}>
        <span className="rounded px-1 font-bold" style={{ background: C.sunSoft, color: C.ink }}>tự điền</span> = app lấy từ từ điển, nên kiểm tra lại. Bấm <b>Sửa</b> ở từng dòng để đổi phiên âm / loại từ trước khi lưu.
        {dict.error ? ' Chưa tra được từ điển — khi lưu, máy chủ sẽ tự điền.' : ''}
      </p>
    </div>
  )
}

function PreviewRow({ row, editing, onEdit, onChange, waiting }: {
  row: DetailsRow; editing: boolean; onEdit: () => void; onChange: (v: DetailsEdit) => void; waiting: boolean
}) {
  const auto = row.autoFilled
  const anyAuto = !!(auto?.ipaUS || auto?.ipaUK || auto?.pos)
  const value: DetailsValue = { ipaUS: row.ipaUS ?? '', ipaUK: row.ipaUK ?? '', pos: row.pos ?? [] }
  return (
    <>
      <tr style={{ borderTop: `1px solid ${C.line}`, background: row.problem ? C.dangerSoft : undefined }}>
        <td className="px-3 py-2 font-bold" style={{ color: C.muted }}>{row.line}</td>
        <td className="px-3 py-2 font-extrabold" style={{ color: C.ink }}>
          {row.word || '—'}
          {row.problem && <div className="text-xs font-bold" style={{ color: C.danger }}>Không lưu: {row.problem}</div>}
        </td>
        <td className="px-3 py-2">
          {!row.problem && (
            <div className="flex flex-wrap items-center gap-1">
              {waiting ? <span className="text-xs" style={{ color: C.muted }}>đang tra…</span> : (
                <>
                  <PosChips pos={value.pos} />
                  <IpaLine ipaUS={value.ipaUS} ipaUK={value.ipaUK} />
                  {!value.ipaUS && !value.ipaUK && !value.pos.length && row.ipaUS !== undefined && <span className="text-xs" style={{ color: C.muted }}>(không có)</span>}
                  {anyAuto && <span className="rounded px-1 text-xs font-bold" style={{ background: C.sunSoft, color: C.ink }}>tự điền</span>}
                </>
              )}
              <button type="button" onClick={onEdit} className="text-xs font-bold underline" style={{ color: C.brand }} aria-label={`Sửa phiên âm ${row.word}`}>
                {editing ? 'Xong' : 'Sửa'}
              </button>
            </div>
          )}
        </td>
        <td className="px-3 py-2" style={{ color: C.ink }}>{row.meaning}</td>
        <td className="px-3 py-2 italic" style={{ color: C.muted }}>{row.example}</td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={5} className="px-3 pb-3">
            <DetailsEditor idPrefix={`row-${row.line}`} value={value} onChange={(v) => onChange(v)} />
          </td>
        </tr>
      )}
    </>
  )
}
