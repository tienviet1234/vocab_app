import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Btn } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { testService, type StudentTest } from '@/lib/testService'
import { dateTimeLabel } from '@/business/recordView'
import { sortStudentTests, studentTestCard } from '@/business/testView'
import { Chip } from './TestsTab'
import { AnimIcon } from '@/components/AnimIcon'

/** Student › class page: the class's timed tests (to do now first). Nothing when there is none. */
export function ClassTests({ classId }: { classId: string }) {
  const q = useQuery({ queryKey: ['my-tests', classId], queryFn: () => testService.forStudent(classId), refetchInterval: 60_000 })
  if (q.isError) return <Alert>{errorMessage(q.error, 'Không tải được bài kiểm tra.')}</Alert>
  if (!q.data?.items.length) return null
  const tests = sortStudentTests(q.data.items)
  const now = tests.filter((t) => ['start', 'scan', 'resume'].includes(studentTestCard(t).kind))
  return (
    <section className="space-y-3 rounded-[28px] p-5" style={{ background: now.length ? C.coralSoft : C.brandSoft }} aria-labelledby="class-tests" data-testid="class-tests">
      <h2 id="class-tests" className="flex items-center gap-2 text-xl font-black" style={{ color: C.ink }}>
        <AnimIcon name={now.length ? 'bell' : 'clock'} size={36} />
        {now.length ? `Có ${now.length} bài kiểm tra đang mở!` : 'Bài kiểm tra'}
      </h2>
      <ul className="space-y-2">
        {tests.map((t) => <TestItem key={t.id} t={t} classId={classId} />)}
      </ul>
    </section>
  )
}

function TestItem({ t, classId }: { t: StudentTest; classId: string }) {
  const card = studentTestCard(t)
  const to = `/app/classes/${classId}/tests/${t.id}`
  return (
    <li className="flex items-start gap-3 rounded-2xl px-3 py-3" style={{ background: C.white }} data-testid="test-item">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ background: card.kind === 'result' ? C.mintSoft : C.sunSoft }} aria-hidden="true">
        <AnimIcon name={card.kind === 'result' ? 'check' : 'clock'} size={40} play={card.kind === 'result' ? 'once' : 'still'} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-extrabold" style={{ color: C.ink, overflowWrap: 'anywhere' }}>{t.title}</div>
          <div className="text-sm" style={{ color: C.muted }}>{t.questionCount} câu · {t.minutes} phút{t.room ? ' · làm tại lớp' : ` · đóng ${dateTimeLabel(t.closesAt)}`}</div>
          <Chip tone={card.tone}>{card.label}</Chip>
        </div>
        {card.kind === 'start' ? <Link to={to} className="shrink-0 self-start sm:self-center"><Btn hop>Làm bài</Btn></Link>
          : card.kind === 'scan' ? <Link to="/thi" className="shrink-0 self-start sm:self-center"><Btn hop>📷 Quét mã</Btn></Link>
          : card.kind === 'resume' ? <Link to={to} className="shrink-0 self-start sm:self-center"><Btn hop>Làm tiếp</Btn></Link>
            : card.kind === 'result' ? <Link to={to} className="shrink-0 self-start sm:self-center"><Btn size="sm" kind="ghost">Xem lại</Btn></Link>
              : null}
      </div>
    </li>
  )
}
