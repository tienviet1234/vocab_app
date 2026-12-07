import { useState } from 'react'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { ACCENT_INFO, setAccent, useAccent, type Accent } from '@/lib/accent'
import { useSubmit } from '@/lib/useSubmit'
import { dictionaryService } from '@/lib/vocabService'
import { POS_CODES, POS_INFO, showIpa, type PosCode, type WordDetails } from '../../../server/src/utils/dictionaryRules'
import { fillableWords, togglePos, wordsMissingDetails } from '@/business/wordDetails'
import { useDictionaryEntries } from './useDictionary'

/** "n" "v" chips; the full Vietnamese name on hover / for screen readers. */
export function PosChips({ pos }: { pos: readonly PosCode[] }) {
  if (!pos.length) return null
  return (
    <span className="inline-flex flex-wrap gap-1">
      {pos.map((p) => (
        <span key={p} title={POS_INFO[p].label} aria-label={POS_INFO[p].label}
          className="rounded-md px-1.5 py-0.5 text-xs font-extrabold" style={{ background: C.mintSoft, color: C.mint }}>
          {POS_INFO[p].abbr}
        </span>
      ))}
    </span>
  )
}

/** Pronunciation as the reader chose (🇺🇸 / 🇬🇧 / both). A missing one is simply not shown. */
export function IpaLine({ ipaUS, ipaUK, big = false }: { ipaUS: string; ipaUK: string; big?: boolean }) {
  const accent = useAccent()
  const parts: { flag: string; label: string; ipa: string }[] = []
  if (accent !== 'uk' && ipaUS) parts.push({ flag: '🇺🇸', label: 'Anh-Mỹ', ipa: ipaUS })
  if (accent !== 'us' && ipaUK) parts.push({ flag: '🇬🇧', label: 'Anh-Anh', ipa: ipaUK })
  // Same in both accents → once.
  const shown = parts.length === 2 && parts[0].ipa === parts[1].ipa ? [{ flag: '', label: '', ipa: parts[0].ipa }] : parts
  if (!shown.length) return null
  return (
    <span className={`inline-flex flex-wrap gap-x-3 ${big ? 'text-lg' : 'text-sm'}`} style={{ color: C.muted }}>
      {shown.map((p) => (
        <span key={p.flag || 'both'} className="font-semibold" lang="en-fonipa">
          {p.flag && <span aria-label={p.label} className="mr-1">{p.flag}</span>}{showIpa(p.ipa)}
        </span>
      ))}
    </span>
  )
}

export function AccentPicker() {
  const accent = useAccent()
  return (
    <div className="inline-flex items-center gap-1 text-sm" role="radiogroup" aria-label="Phiên âm hiển thị">
      <span className="mr-1 font-bold" style={{ color: C.muted }}>Phiên âm:</span>
      {(Object.keys(ACCENT_INFO) as Accent[]).map((a) => (
        <button key={a} type="button" role="radio" aria-checked={accent === a} onClick={() => setAccent(a)}
          className="rounded-lg px-2 py-1 font-bold"
          style={{ background: accent === a ? C.brandSoft : C.white, color: accent === a ? C.brand : C.muted, border: `2px solid ${accent === a ? C.brand : C.line}` }}>
          {ACCENT_INFO[a].flag} {ACCENT_INFO[a].label}
        </button>
      ))}
    </div>
  )
}

/**
 * Fill EMPTY pronunciation / part of speech of words already saved on this day (e.g.
 * entered before the app had a dictionary). Never replaces a value. Shown only while the
 * dictionary can fill something (fillableWords — same rule as the server). Teacher: the
 * whole class's words; student: their own.
 */
export function FillDetailsButton({ classId, date, onDone, words }: {
  classId: string; date: string; onDone: () => Promise<unknown>; words: (WordDetails & { word: string })[]
}) {
  const { run, busy, error } = useSubmit()
  const [result, setResult] = useState<string | null>(null)
  const candidates = wordsMissingDetails(words)
  const dict = useDictionaryEntries(candidates.map((w) => w.word))
  const missing = fillableWords(candidates, dict.entries).length
  if (!missing && !result) return null
  return (
    <div className="space-y-2">
      {missing > 0 && (
        <Btn kind="ghost" size="sm" disabled={busy}
          onClick={() => run(async () => {
            const r = await dictionaryService.fill(classId, date)
            await onDone()
            setResult(r.filled
              ? `Đã điền cho ${r.filled} từ.${r.notFound ? ` ${r.notFound} từ còn ô trống mà từ điển của app không có — gõ tay ở nút Sửa.` : ''}`
              : 'Không còn gì để điền — các ô còn trống từ điển của app không có, gõ tay ở nút Sửa.')
          })}>
          {busy ? 'Đang điền...' : `✨ Điền phiên âm & loại từ còn trống (${missing} từ)`}
        </Btn>
      )}
      {result && <Alert kind="success">{result}</Alert>}
      {error && <Alert>{error}</Alert>}
    </div>
  )
}

export interface DetailsValue { ipaUS: string; ipaUK: string; pos: PosCode[] }

/** Edit pronunciation (US, UK) and parts of speech; the first part of speech picked is the main one. */
export function DetailsEditor({ value, onChange, idPrefix }: { value: DetailsValue; onChange: (v: DetailsValue) => void; idPrefix: string }) {
  const input = (key: 'ipaUS' | 'ipaUK', label: string) => (
    <label className="block space-y-1" htmlFor={`${idPrefix}-${key}`}>
      <span className="block text-sm font-bold" style={{ color: C.ink }}>{label}</span>
      <input
        id={`${idPrefix}-${key}`} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        placeholder="ˈæp.əl" lang="en-fonipa" autoCapitalize="none" spellCheck={false}
        className="w-full rounded-2xl px-3 py-2 outline-none" style={{ border: `2px solid ${C.line}`, color: C.ink, background: C.white }}
      />
    </label>
  )
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {input('ipaUS', '🇺🇸 Phiên âm Anh-Mỹ')}
        {input('ipaUK', '🇬🇧 Phiên âm Anh-Anh')}
      </div>
      <div>
        <span className="block text-sm font-bold" style={{ color: C.ink }}>Loại từ <span className="font-semibold" style={{ color: C.muted }}>(chọn trước = loại chính)</span></span>
        <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="Loại từ">
          {POS_CODES.map((p) => {
            const on = value.pos.includes(p)
            return (
              <button key={p} type="button" aria-pressed={on} onClick={() => onChange({ ...value, pos: togglePos(value.pos, p) })}
                className="rounded-lg px-2 py-1 text-xs font-bold"
                style={{ background: on ? C.mintSoft : C.white, color: on ? C.mint : C.muted, border: `2px solid ${on ? C.mint : C.line}` }}>
                {POS_INFO[p].label} ({POS_INFO[p].abbr})
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
