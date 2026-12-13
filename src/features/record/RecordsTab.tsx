import { Link } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Alert, Btn, Card, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { recordService } from '@/lib/recordService'
import type { TeacherClassDetail } from '@/lib/services'
import { EVIDENCE_KEEP_DAYS } from '../../../server/src/utils/evidenceRules'
import { LogList } from './StudentRecordPage'

/**
 * Teacher › class › "🗂️ Hồ sơ & nhật ký": open one student's "Hồ sơ học tập", and the class's
 * log of actions (who did what, when) — read-only, kept EVIDENCE_KEEP_DAYS days.
 */
export function RecordsTab({ cls }: { cls: TeacherClassDetail }) {
  const log = useInfiniteQuery({
    queryKey: ['activity', cls.id],
    queryFn: ({ pageParam }) => recordService.activity(cls.id, { before: pageParam ?? undefined, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.more && last.items.length ? last.items[last.items.length - 1].at : null),
    refetchOnMount: 'always',
  })
  const lines = log.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <div className="space-y-5">
      <p className="rounded-2xl px-4 py-2 text-sm font-semibold" style={{ background: C.brandSoft, color: C.ink }}>
        🔒 Mọi câu trả lời, bài nộp, điểm và thao tác được lưu {EVIDENCE_KEEP_DAYS} ngày, không ai sửa hay xóa được — dùng làm bằng chứng khi cần trao đổi với phụ huynh.
      </p>
      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>🗂️ Hồ sơ học tập từng em</h2>
        {cls.students.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="record-students">
            {cls.students.map((s) => (
              <li key={s.id}>
                <Link to={`/app/classes/${cls.id}/students/${s.id}`} className="flex items-center justify-between gap-2 rounded-2xl px-4 py-3 font-extrabold hover:brightness-[0.97]"
                  style={{ background: C.bg, color: C.ink, border: `2px solid ${C.line}` }}
                >
                  <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>{s.name} <span className="text-sm font-semibold" style={{ color: C.muted }}>@{s.username}</span></span>
                  <span aria-hidden="true" style={{ color: C.brand }}>→</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="font-semibold" style={{ color: C.muted }}>Lớp chưa có học sinh.</p>}
        <p className="text-sm font-semibold" style={{ color: C.muted }}>Em đã rời lớp: hồ sơ vẫn mở được từ dòng "Xóa em khỏi lớp" trong nhật ký bên dưới.</p>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-black" style={{ color: C.ink }}>🧾 Nhật ký của lớp</h2>
        {log.isLoading ? <Spinner /> : log.isError ? <Alert>{errorMessage(log.error)}</Alert> : lines.length ? (
          <>
            <LogList lines={lines} classId={cls.id} />
            {log.hasNextPage && (
              <Btn kind="ghost" size="sm" onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
                {log.isFetchingNextPage ? 'Đang tải...' : 'Xem thêm'}
              </Btn>
            )}
          </>
        ) : <p className="font-semibold" style={{ color: C.muted }}>Chưa có thao tác nào.</p>}
      </Card>
    </div>
  )
}
