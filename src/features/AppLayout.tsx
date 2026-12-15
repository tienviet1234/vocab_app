import { Link, Outlet } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Btn, Logo } from '@/components/ui'
import { C } from '@/constants/colors'
import { useAuthStore } from '@/store/authStore'
import { AnimIcon } from '@/components/AnimIcon'

export function AppLayout() {
  const { user, signOut } = useAuthStore()
  const qc = useQueryClient()
  // Shared devices: the next person must not see this person's cached classes, groups, mistakes.
  const leave = () => signOut().then(() => qc.clear())
  return (
    <div className="min-h-dvh" style={{ background: C.bg }}>
      <header className="sticky top-0 z-10 border-b print:hidden" style={{ background: C.white, borderColor: C.line }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/app" aria-label="Trang chủ"><Logo size={34} /></Link>
          <div className="flex items-center gap-3">
            {user?.role === 'student' && (
              <Link to="/app/boxes" className="inline-flex items-center gap-1.5 rounded-2xl py-1 pr-3 pl-2 text-sm font-extrabold" style={{ background: C.sunSoft, color: C.ink }}><AnimIcon name="gift" size={24} />Hộp mù</Link>
            )}
            <div className="hidden text-right sm:block">
              <div className="text-sm font-extrabold" style={{ color: C.ink }}>{user?.name}</div>
              <div className="text-xs font-semibold" style={{ color: C.muted }}>
                {user?.role === 'teacher' ? 'Giáo viên' : `@${user?.username}`}
              </div>
            </div>
            <Btn kind="ghost" size="sm" onClick={() => void leave()}>Đăng xuất</Btn>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 pb-16">
        <Outlet />
      </main>
    </div>
  )
}
