import { useState } from 'react'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { QrCode } from '@/components/QrCode'
import { familyService, type IssuedCard } from '@/lib/familyService'
import type { ClassStudent, TeacherClassDetail } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { LoginCardFace, PrintSheet } from '@/features/auth/LoginCard'
import { PicturePicker } from '@/features/auth/PicturePicker'
import type { PictureId } from '../../../server/src/utils/familyRules'
import { dateTimeLabel } from '@/business/recordView'

export const joinLink = (code: string) => `${window.location.origin}/join?code=${code}`

/** The class QR parents scan to open their child's account — big enough for the classroom TV. */
export function ClassJoinQr({ cls }: { cls: TeacherClassDetail }) {
  const [big, setBig] = useState(false)
  const qr = (size: number) => <QrCode value={joinLink(cls.joinCode)} size={size} label={`Mã QR vào lớp ${cls.name}`} testId="class-qr" />
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="rounded-2xl p-2" style={{ border: `2px solid ${C.line}` }}>{qr(132)}</div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-extrabold" style={{ color: C.ink }}>Phụ huynh quét mã này để đăng ký cho con</p>
        <p className="text-sm" style={{ color: C.muted }}>Phụ huynh điền tên con, chọn cùng con một con vật bí mật — app tạo thẻ đăng nhập cho con.</p>
        <Btn kind="soft" onClick={() => setBig(true)}>🔍 Phóng to / in mã QR</Btn>
      </div>
      {big && (
        <PrintSheet title={`Mã QR lớp ${cls.name}`} onClose={() => setBig(false)}>
          <div className="space-y-4 rounded-[28px] p-6 text-center" style={{ background: C.white, border: `2px solid ${C.line}` }}>
            <div className="text-3xl font-black" style={{ color: C.ink }}>Lớp {cls.name}</div>
            <div className="flex justify-center">{qr(Math.min(520, window.innerWidth - 80))}</div>
            <div className="text-xl font-extrabold" style={{ color: C.brand }}>Phụ huynh quét mã để đăng ký cho con</div>
            <div className="text-lg font-bold" style={{ color: C.muted }}>hoặc mở app, nhập mã lớp: <span className="tracking-[0.2em]" style={{ color: C.ink }}>{cls.joinCode}</span></div>
          </div>
        </PrintSheet>
      )}
    </div>
  )
}

/** Card + animal status of one child, as chips on the student row. */
export function CardStatus({ s }: { s: ClassStudent }) {
  const chip = (ok: boolean, text: string, testId: string) => (
    <span className="rounded-full px-2.5 py-0.5 text-xs font-extrabold" data-testid={testId}
      style={{ background: ok ? C.mintSoft : C.coralSoft, color: ok ? C.mintInk : C.ink }}>{text}</span>
  )
  return (
    <div className="flex flex-wrap gap-1.5">
      {chip(!!s.cardIssuedAt, s.cardIssuedAt ? `Thẻ cấp ${dateTimeLabel(s.cardIssuedAt)}` : 'Chưa có thẻ', 'card-status')}
      {chip(s.hasPicture, s.hasPicture ? 'Đã có con vật bí mật' : 'Chưa có con vật bí mật', 'picture-status')}
    </div>
  )
}

/**
 * New login cards for some children, then the print sheet. A new card replaces the old one at
 * once and signs the child out — so it always asks first, naming who.
 */
export function useIssueCards(cls: TeacherClassDetail, refresh: () => Promise<unknown>) {
  const { run, busy, error } = useSubmit()
  const [sheet, setSheet] = useState<IssuedCard[] | null>(null)
  const issue = (students: ClassStudent[]) => {
    if (!students.length || busy) return
    const who = students.length === 1 ? students[0].name : `${students.length} em`
    if (!window.confirm(`Cấp thẻ mới cho ${who}? Thẻ cũ (nếu có) hết tác dụng ngay, các em đăng nhập lại bằng thẻ mới. Thẻ chỉ hiện 1 lần — in luôn nhé.`)) return
    void run(async () => {
      const r = await familyService.issueCards(cls.id, students.map((s) => s.id))
      setSheet(r.items)
      await refresh()
    })
  }
  const view = sheet && (
    <PrintSheet
      title={`Thẻ đăng nhập lớp ${cls.name} (${sheet.length})`}
      onClose={() => setSheet(null)}
      note={<Alert kind="info">Thẻ chỉ hiện lần này. Đóng lại là không xem lại được — muốn in lần nữa thì cấp thẻ mới.{sheet.some((c) => !c.hasPicture) ? ' Em chưa có con vật bí mật: đặt cho em ở danh sách học sinh thì thẻ mới dùng được.' : ''}</Alert>}
    >
      <div className="print-cards grid gap-3 sm:grid-cols-2" data-testid="card-sheet">
        {sheet.map((c) => <LoginCardFace key={c.studentId} shortName={c.shortName} fullName={c.name} className={cls.name} token={c.token} />)}
      </div>
    </PrintSheet>
  )
  return { issue, busy, error, view }
}

/** The teacher sets a new secret animal with the child (forgotten / never had one). */
export function PictureSetter({ classId, student, onDone }: { classId: string; student: ClassStudent; onDone: () => Promise<unknown> }) {
  const [picture, setPicture] = useState<PictureId | null>(null)
  const [saved, setSaved] = useState(false)
  const { run, busy, error } = useSubmit()
  const save = () => {
    if (!picture) return
    void run(async () => { await familyService.setPicture(classId, student.id, picture); setSaved(true); await onDone() })
  }
  return (
    <div className="space-y-2 rounded-2xl p-3" style={{ background: C.bg }} data-testid="picture-setter">
      <p className="text-sm font-bold" style={{ color: C.ink }}>Cho {student.name} tự chọn con vật bí mật mới (cô đừng nói ra):</p>
      <div className="max-w-sm"><PicturePicker value={picture} onPick={(p) => { setPicture(p); setSaved(false) }} label={`Con vật bí mật mới của ${student.name}`} /></div>
      {error && <Alert>{error}</Alert>}
      {saved ? <Alert kind="success">Đã đặt con vật mới. Lần quét thẻ sau em chọn con vật này.</Alert>
        : <Btn size="sm" onClick={save} disabled={!picture || busy}>{busy ? 'Đang lưu...' : 'Lưu con vật'}</Btn>}
    </div>
  )
}
