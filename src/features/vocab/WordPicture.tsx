import { useRef, useState, type FormEvent } from 'react'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { useSubmit } from '@/lib/useSubmit'
import { pictureService, pictureSrc, type VocabWord } from '@/lib/vocabService'
import { shrinkPicture } from '@/lib/imageShrink'
import { emojiProblem, suggestEmoji } from '../../../server/src/utils/imageRules'

/**
 * A word's picture (phase 10): the uploaded picture if there is one, else its emoji, else
 * nothing. `label` is what a screen reader hears — pass a neutral one where the picture
 * IS the question ("Nhìn hình chọn từ"), or the word would give the answer away; '' when
 * the word is written right next to it (decorative).
 */
export function WordPicture({ emoji, imageUrl, size, label, tile = false, className = '' }: {
  emoji?: string; imageUrl?: string; size: number; label: string; tile?: boolean; className?: string
}) {
  const [broken, setBroken] = useState(false)
  const showImage = !!imageUrl && !broken
  if (!showImage && !emoji) return null
  const box = { width: size, height: size, borderRadius: Math.max(10, Math.round(size * 0.22)) }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
      style={{ ...box, background: tile ? C.bg : 'transparent' }}
      data-testid="word-picture"
    >
      {showImage ? (
        <img
          src={pictureSrc(imageUrl!)} alt={label} width={size} height={size} loading="lazy" decoding="async"
          onError={() => setBroken(true)} className="h-full w-full object-cover" style={{ background: C.white }}
        />
      ) : (
        <span {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} style={{ fontSize: Math.round(size * (tile ? 0.62 : 0.8)), lineHeight: 1 }}>{emoji}</span>
      )}
    </span>
  )
}

/** Teacher: set the word's emoji (with a suggestion) and/or upload a picture from the device. */
export function PictureEditor({ word, onSaved, onClose }: { word: VocabWord; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const [emoji, setEmoji] = useState(word.emoji)
  const [stage, setStage] = useState<'' | 'shrinking' | 'uploading'>('')
  const [note, setNote] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const { run, busy, error, setError } = useSubmit()
  const suggestion = suggestEmoji(word.word)
  const problem = emojiProblem(emoji)
  const emojiChanged = emoji.replace(/\s+/g, '') !== word.emoji

  const saveEmoji = (e?: FormEvent, value = emoji) => {
    e?.preventDefault()
    if (emojiProblem(value)) return
    void run(async () => {
      await pictureService.setEmoji(word.id, value)
      await onSaved()
      setEmoji(value.replace(/\s+/g, ''))
      setNote(value ? 'Đã lưu emoji.' : 'Đã bỏ emoji.')
    })
  }

  const upload = (file: File | undefined) => {
    if (!file) return
    setNote('')
    void run(async () => {
      try {
        setStage('shrinking')
        let shrunk
        try {
          shrunk = await shrinkPicture(file)
        } catch (err) {
          // Reading/shrinking happens on this device: its own message, not a server error.
          setError(err instanceof Error ? err.message : 'Không đọc được ảnh này.')
          return
        }
        setStage('uploading')
        await pictureService.setImage(word.id, shrunk.base64)
        await onSaved()
        setNote(`Đã lưu ảnh (${Math.max(1, Math.round(shrunk.bytes / 1024))} KB).`)
      } finally {
        setStage('')
        if (fileInput.current) fileInput.current.value = ''
      }
    })
  }

  const removeImage = () => {
    if (!window.confirm(`Gỡ ảnh của "${word.word}"?${word.emoji ? ' Từ sẽ hiện emoji thay thế.' : ''}`)) return
    setNote('')
    void run(async () => {
      await pictureService.removeImage(word.id)
      await onSaved()
      setNote('Đã gỡ ảnh.')
    })
  }

  return (
    <div className="mt-3 space-y-4 rounded-2xl p-4" style={{ background: C.bg }} data-testid="picture-editor">
      <div className="flex items-start gap-4">
        <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl" style={{ background: C.white, boxShadow: `0 4px 14px ${C.line}` }}>
          {word.imageUrl || word.emoji
            ? <WordPicture emoji={word.emoji} imageUrl={word.imageUrl} size={80} label={`Hình của ${word.word}`} />
            : <span className="px-2 text-center text-xs font-bold" style={{ color: C.muted }}>Chưa có hình</span>}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-lg font-black" style={{ color: C.ink }}>Hình cho “{word.word}”</div>
          <p className="text-sm" style={{ color: C.muted }}>
            Có ảnh thì học sinh thấy ảnh, không có thì thấy emoji. Hình hiện trong danh sách từ, thẻ từ và câu “Nhìn hình chọn từ”.
          </p>
        </div>
      </div>

      <form onSubmit={saveEmoji} className="space-y-2">
        <label htmlFor={`emoji-${word.id}`} className="block text-sm font-bold" style={{ color: C.ink }}>Emoji</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`emoji-${word.id}`} value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder={suggestion || '🙂'}
            autoComplete="off" spellCheck={false} aria-invalid={!!problem}
            className="w-28 rounded-2xl px-3 py-2 text-center text-2xl outline-none"
            style={{ border: `2px solid ${problem ? C.danger : C.line}`, color: C.ink, background: C.white }}
          />
          {suggestion && suggestion !== emoji.replace(/\s+/g, '') && (
            <Btn kind="soft" size="sm" onClick={() => setEmoji(suggestion)} aria-label={`Dùng emoji gợi ý ${suggestion}`}>✨ Gợi ý: {suggestion}</Btn>
          )}
          <Btn type="submit" size="sm" disabled={busy || !!problem || !emojiChanged}>Lưu emoji</Btn>
          {word.emoji && <Btn kind="ghost" size="sm" disabled={busy} onClick={() => { setEmoji(''); saveEmoji(undefined, '') }}>Bỏ emoji</Btn>}
        </div>
        {problem && <p className="text-sm font-semibold" style={{ color: C.danger }}>{problem}</p>}
      </form>

      <div className="space-y-2">
        <span className="block text-sm font-bold" style={{ color: C.ink }}>Ảnh từ máy</span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput} id={`image-${word.id}`} type="file" accept="image/*" className="sr-only"
            onChange={(e) => upload(e.target.files?.[0])} disabled={busy}
          />
          <Btn kind="soft" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
            {stage === 'shrinking' ? 'Đang thu nhỏ ảnh…' : stage === 'uploading' ? 'Đang tải lên…' : word.imageUrl ? '📷 Đổi ảnh khác' : '📷 Chọn ảnh'}
          </Btn>
          {word.imageUrl && <Btn kind="danger" size="sm" disabled={busy} onClick={removeImage}>Gỡ ảnh</Btn>}
        </div>
        <p className="text-xs" style={{ color: C.muted }}>
          Ảnh được thu nhỏ ngay trên máy (khoảng 20 KB) và chỉ lưu trong Sổ Từ, không gửi đi nơi khác. Không nên dùng ảnh có mặt học sinh.
        </p>
      </div>

      {error && <Alert>{error}</Alert>}
      {note && !error && <Alert kind="success">{note}</Alert>}
      <div className="flex justify-end">
        <Btn kind="ghost" size="sm" onClick={() => { setError(null); onClose() }}>Xong</Btn>
      </div>
    </div>
  )
}

/**
 * Teacher: give every word of the day without an emoji its suggested one. The words and
 * emoji are listed on the button's card before anything is saved; each can be changed
 * or removed afterwards (tap the picture). Words with an emoji already are not touched.
 */
export function EmojiFillButton({ classId, date, words, onDone }: {
  classId: string; date: string; words: Pick<VocabWord, 'word' | 'emoji'>[]; onDone: () => Promise<unknown>
}) {
  const { run, busy, error } = useSubmit()
  const [result, setResult] = useState<string | null>(null)
  const planned = words.filter((w) => !w.emoji).map((w) => ({ word: w.word, emoji: suggestEmoji(w.word) })).filter((w) => w.emoji)
  if (!planned.length && !result) return null
  const shown = planned.slice(0, 10)
  return (
    <div className="space-y-2">
      {planned.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Btn kind="ghost" size="sm" disabled={busy}
            onClick={() => run(async () => {
              const r = await pictureService.fillEmoji(classId, date)
              await onDone()
              setResult(r.filled ? `Đã gắn emoji cho ${r.filled} từ. Bấm vào hình của từ để đổi hoặc bỏ.` : 'Các từ này vừa có emoji rồi.')
            })}>
            {busy ? 'Đang gắn...' : `✨ Gắn emoji gợi ý (${planned.length} từ)`}
          </Btn>
          <span className="text-sm" style={{ color: C.muted }} aria-label="Emoji sẽ gắn">
            {shown.map((w) => `${w.emoji} ${w.word}`).join(' · ')}{planned.length > shown.length ? ` · +${planned.length - shown.length} từ` : ''}
          </span>
        </div>
      )}
      {result && <Alert kind="success">{result}</Alert>}
      {error && <Alert>{error}</Alert>}
    </div>
  )
}
