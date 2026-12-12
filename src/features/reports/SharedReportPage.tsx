import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { AxiosError } from 'axios'
import { Logo, Spinner } from '@/components/ui'
import { C } from '@/constants/colors'
import { errorMessage } from '@/lib/api'
import { reportService } from '@/lib/reportService'
import { dayMonthVN } from '@/business/reportView'
import { MascotAvatar } from '@/features/points/boardParts'
import { ProgressReportView } from './ProgressReportView'

/** Keeps the page out of search engines and the link out of the Referer header while it is open. */
function usePrivatePage() {
  useEffect(() => {
    const added = [
      Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' }),
      Object.assign(document.createElement('meta'), { name: 'referrer', content: 'no-referrer' }),
    ]
    added.forEach((m) => document.head.appendChild(m))
    const title = document.title
    document.title = 'Phiếu tiến độ · Sổ Từ'
    return () => { added.forEach((m) => m.remove()); document.title = title }
  }, [])
}

/**
 * /phieu/:token — what a parent opens from the teacher's link. No account, no menu, no way
 * into the app: just the page the teacher prepared (a snapshot), until the link ends.
 */
export function SharedReportPage() {
  const { token = '' } = useParams()
  usePrivatePage()
  const q = useQuery({ queryKey: ['shared-report', token], queryFn: () => reportService.shared(token), retry: false })

  return (
    <main className="mx-auto min-h-screen max-w-2xl space-y-4 px-3 py-5 sm:px-4 sm:py-8" style={{ background: C.bg }}>
      {q.isLoading ? (
        <Spinner label="Đang mở phiếu..." />
      ) : q.data ? (
        <ProgressReportView
          data={q.data.data}
          footer={(
            <footer className="space-y-1 px-1 pt-2 text-center text-sm font-semibold" style={{ color: C.muted }}>
              <p>Phiếu {q.data.data.teacherName ? `do ${q.data.data.teacherName} ` : ''}gửi ngày {dayMonthVN(q.data.createdAt)} · xem được đến hết ngày {dayMonthVN(q.data.expiresAt)}.</p>
              <p>Đường link này chỉ dành cho phụ huynh của bé, xin đừng chia sẻ cho người khác.</p>
              <p className="flex justify-center pt-2"><Logo size={26} /></p>
            </footer>
          )}
        />
      ) : (
        <Unavailable status={(q.error as AxiosError | null)?.response?.status} message={errorMessage(q.error, 'Chưa mở được phiếu. Kiểm tra mạng rồi tải lại trang nhé.')} />
      )}
    </main>
  )
}

function Unavailable({ status, message }: { status?: number; message: string }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl p-6 text-center" style={{ background: C.white, border: `2px solid ${C.line}` }} data-testid="report-unavailable">
      <MascotAvatar mascotId="meo-muop" size={96} />
      <h1 className="text-xl font-black" style={{ color: C.ink }}>{status === 410 ? 'Phiếu này không còn mở được' : status === 404 || status === 400 ? 'Không tìm thấy phiếu' : 'Chưa mở được phiếu'}</h1>
      <p className="max-w-md font-semibold" style={{ color: C.muted }} role="alert">{message}</p>
      <Logo size={26} />
    </section>
  )
}
