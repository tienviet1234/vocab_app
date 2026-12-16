import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { TeacherVocabTab } from '@/features/vocab/TeacherVocabTab'
import { MonitoringTab } from './MonitoringTab'
import { SortingTab } from './SortingTab'
import { HomeworkTab } from '@/features/homework/HomeworkTab'
import { ParentReportTab } from '@/features/reports/ParentReportTab'
import { RecordsTab } from '@/features/record/RecordsTab'
import { TestsTab } from '@/features/tests/TestsTab'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Btn, Card, Field, Spinner, PageError } from '@/components/ui'
import { C } from '@/constants/colors'
import { passwordProblem } from '@/business/accountRules'
import { errorMessage } from '@/lib/api'
import { classService, type ClassStudent, type TeacherClassDetail } from '@/lib/services'
import { useSubmit } from '@/lib/useSubmit'
import { CardStatus, ClassJoinQr, PictureSetter, joinLink, useIssueCards } from './LoginCards'

export function ClassDetailPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab = rawTab === 'students' || rawTab === 'monitoring' || rawTab === 'sorting' || rawTab === 'homework' || rawTab === 'parents' || rawTab === 'records' || rawTab === 'tests' ? rawTab : 'vocab'
  const detail = useQuery({ queryKey: ['class', id], queryFn: () => classService.get(id) })

  if (detail.isLoading) return <Spinner />
  // A failed refresh (tab switch) keeps the page already shown; only a first load that fails shows the error.
  if (!detail.data) return <PageError>{errorMessage(detail.error, 'Không mở được lớp này.')}</PageError>
  const cls = detail.data
  const tabs = [
    { key: 'vocab', label: '📚 Từ vựng' },
    { key: 'homework', label: '📝 Bài tập' },
    { key: 'tests', label: '⏱️ Kiểm tra' },
    { key: 'monitoring', label: '📊 Theo dõi' },
    { key: 'records', label: '🗂️ Hồ sơ & nhật ký' },
    { key: 'parents', label: '👪 Phụ huynh' },
    { key: 'sorting', label: '🧩 Loại từ & nhóm' },
    { key: 'students', label: `👧 Học sinh & mã lớp (${cls.students.length})` },
  ] as const

  return (
    <div className="space-y-6">
      <Link to="/app" className="text-sm font-bold" style={{ color: C.muted }}>← Tất cả lớp</Link>
      <ClassHeader cls={cls} />
      <div className="flex gap-2 overflow-x-auto border-b" style={{ borderColor: C.line }} role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key} type="button" role="tab" aria-selected={tab === t.key}
            onClick={() => {
              setParams(t.key === 'vocab' ? {} : { tab: t.key }, { replace: true })
              // Students may have joined (or left) while the page was open: tabs list them.
              void detail.refetch()
            }}
            className="-mb-px shrink-0 border-b-4 px-3 py-2 font-extrabold"
            style={{ borderColor: tab === t.key ? C.brand : 'transparent', color: tab === t.key ? C.brand : C.muted }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'vocab' ? (
        <TeacherVocabTab classId={cls.id} students={cls.students} />
      ) : tab === 'homework' ? (
        <HomeworkTab cls={cls} />
      ) : tab === 'tests' ? (
        <TestsTab cls={cls} />
      ) : tab === 'records' ? (
        <RecordsTab cls={cls} />
      ) : tab === 'parents' ? (
        <ParentReportTab cls={cls} />
      ) : tab === 'monitoring' ? (
        <MonitoringTab classId={cls.id} />
      ) : tab === 'sorting' ? (
        <SortingTab cls={cls} />
      ) : (
        <>
          <JoinCodeCard cls={cls} />
          <StudentsCard cls={cls} />
        </>
      )}
    </div>
  )
}

function useRefreshClass(id: string) {
  const qc = useQueryClient()
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ['class', id] }),
    qc.invalidateQueries({ queryKey: ['classes'] }),
  ])
}

function ClassHeader({ cls }: { cls: TeacherClassDetail }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(cls.name)
  const { run, busy, error } = useSubmit()
  const refresh = useRefreshClass(cls.id)

  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await classService.update(cls.id, { name: name.trim() })
      await refresh()
      setEditing(false)
    })
  }
  const toggleArchive = () => {
    const question = cls.archived
      ? `Mở lại lớp "${cls.name}"? Học sinh lại vào được bằng mã lớp.`
      : `Đóng lớp "${cls.name}"? Không ai vào thêm được bằng mã lớp. Học sinh đang trong lớp vẫn giữ nguyên.`
    if (!window.confirm(question)) return
    void run(async () => {
      await classService.update(cls.id, { archived: !cls.archived })
      await refresh()
    })
  }

  return (
    <div className="space-y-2">
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <div className="min-w-60 flex-1"><Field label="Tên lớp" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} required /></div>
          <Btn type="submit" disabled={busy || !name.trim()}>Lưu</Btn>
          <Btn kind="ghost" onClick={() => { setEditing(false); setName(cls.name) }}>Hủy</Btn>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-black" style={{ color: C.ink }}>{cls.name}</h1>
          {cls.archived && <span className="rounded-full px-3 py-1 text-sm font-bold" style={{ background: C.line, color: C.muted }}>Đã đóng</span>}
          <Btn kind="ghost" size="sm" onClick={() => setEditing(true)}>Đổi tên</Btn>
          <Btn kind="ghost" size="sm" onClick={toggleArchive} disabled={busy}>{cls.archived ? 'Mở lại lớp' : 'Đóng lớp'}</Btn>
          <Link to={`/app/classes/${cls.id}/leaderboard`}><Btn kind="soft" size="sm">🏆 Bảng thi đua · 📺 chiếu TV</Btn></Link>
          <Link to={`/app/classes/${cls.id}/yard`}><Btn kind="soft" size="sm">🏡 Sân lớp · 📺 chiếu TV</Btn></Link>
          {cls.leaderboardOn === false && <span className="text-sm font-bold" style={{ color: C.muted }}>(đang ẩn với học sinh)</span>}
        </div>
      )}
      {error && <Alert>{error}</Alert>}
    </div>
  )
}

function JoinCodeCard({ cls }: { cls: TeacherClassDetail }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const { run, busy, error } = useSubmit()
  const refresh = useRefreshClass(cls.id)
  const link = joinLink(cls.joinCode)

  const copy = async (what: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(what === 'code' ? cls.joinCode : link)
      setCopied(what)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      window.prompt('Chép thủ công:', what === 'code' ? cls.joinCode : link)
    }
  }
  const regenerate = () => {
    if (!window.confirm(`Đổi mã lớp? Mã cũ ${cls.joinCode} sẽ không dùng được nữa. Học sinh đã vào lớp không bị ảnh hưởng.`)) return
    void run(async () => { await classService.regenerateCode(cls.id); await refresh() })
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm font-bold" style={{ color: C.muted }}>Mã lớp — phụ huynh quét QR bên dưới hoặc nhập mã</div>
          <div className="text-5xl font-black tracking-[0.2em]" style={{ color: C.brand }} data-testid="join-code">{cls.joinCode}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn kind="soft" onClick={() => void copy('code')}>{copied === 'code' ? '✓ Đã chép mã' : 'Chép mã'}</Btn>
          <Btn kind="soft" onClick={() => void copy('link')}>{copied === 'link' ? '✓ Đã chép link' : 'Chép link vào lớp'}</Btn>
          <Btn kind="ghost" onClick={regenerate} disabled={busy}>Đổi mã</Btn>
        </div>
      </div>
      <ClassJoinQr cls={cls} />
      {cls.archived && <Alert kind="info">Lớp đang đóng, mã này tạm không dùng được.</Alert>}
      {error && <Alert>{error}</Alert>}
    </Card>
  )
}

function StudentsCard({ cls }: { cls: TeacherClassDetail }) {
  const refresh = useRefreshClass(cls.id)
  const cards = useIssueCards(cls, refresh)
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-black" style={{ color: C.ink }}>Học sinh ({cls.students.length})</h2>
        {cls.students.length > 0 && <Btn kind="soft" onClick={() => cards.issue(cls.students)} disabled={cards.busy}>🪪 In thẻ đăng nhập cả lớp</Btn>}
      </div>
      {cards.error && <Alert>{cards.error}</Alert>}
      {cls.students.length === 0 ? (
        <p style={{ color: C.muted }}>Chưa có em nào. Phụ huynh quét mã QR của lớp ở trên để đăng ký cho con.</p>
      ) : (
        <ul className="divide-y" style={{ borderColor: C.line }}>
          {cls.students.map((s) => <StudentRow key={s.id} classId={cls.id} student={s} onNewCard={() => cards.issue([s])} />)}
        </ul>
      )}
      {cards.view}
    </Card>
  )
}

function StudentRow({ classId, student, onNewCard }: { classId: string; student: ClassStudent; onNewCard: () => void }) {
  const [resetting, setResetting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [password, setPassword] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const { run, busy, error } = useSubmit()
  const refresh = useRefreshClass(classId)
  const pwError = password ? passwordProblem(password, 'student') : null

  const reset = (e: FormEvent) => {
    e.preventDefault()
    if (passwordProblem(password, 'student')) return
    void run(async () => {
      await classService.resetPassword(classId, student.id, password)
      setDone(`Mật khẩu mới của ${student.name}: ${password}`)
      setResetting(false)
      setPassword('')
    })
  }
  const remove = () => {
    if (!window.confirm(`Xóa ${student.name} (@${student.username}) khỏi lớp? Tài khoản của em vẫn còn, em có thể vào lại bằng mã lớp.`)) return
    void run(async () => { await classService.removeStudent(classId, student.id); await refresh() })
  }

  return (
    <li className="space-y-2 py-3" style={{ borderColor: C.line }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-extrabold" style={{ color: C.ink }}>{student.name}</div>
          <div className="text-sm" style={{ color: C.muted }}>@{student.username}</div>
          <CardStatus s={student} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn kind="ghost" size="sm" onClick={onNewCard}>Cấp thẻ mới</Btn>
          <Btn kind="ghost" size="sm" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>Đặt con vật</Btn>
          <Btn kind="ghost" size="sm" onClick={() => { setResetting((v) => !v); setDone(null) }}>Đặt lại mật khẩu</Btn>
          <Btn kind="danger" size="sm" onClick={remove} disabled={busy}>Xóa khỏi lớp</Btn>
        </div>
      </div>
      {resetting && (
        <form onSubmit={reset} className="flex flex-wrap items-end gap-2">
          <div className="min-w-52 flex-1">
            <Field label={`Mật khẩu mới cho ${student.name}`} value={password} onChange={(e) => setPassword(e.target.value)} error={pwError} hint="Ít nhất 6 ký tự." autoFocus />
          </div>
          <Btn type="submit" disabled={busy || !password || !!pwError}>Lưu mật khẩu</Btn>
        </form>
      )}
      {picking && <PictureSetter classId={classId} student={student} onDone={refresh} />}
      {done && <Alert kind="success">{done}. Em sẽ phải đăng nhập lại trên mọi máy.</Alert>}
      {error && <Alert>{error}</Alert>}
    </li>
  )
}
