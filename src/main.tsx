import { StrictMode, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource/nunito/400.css'
import '@fontsource/nunito/700.css'
import '@fontsource/nunito/800.css'
import '@fontsource/nunito/900.css'
import './index.css'
import { Spinner } from '@/components/ui'
import { setOnSessionLost } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { safeNext } from '@/business/safeNext'
import { AppLayout } from '@/features/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { TeacherRegisterPage } from '@/features/auth/TeacherRegisterPage'
import { JoinPage } from '@/features/auth/JoinPage'
import { CardLoginPage } from '@/features/auth/CardLoginPage'
import { TeacherHome } from '@/features/teacher/TeacherHome'
import { ClassDetailPage } from '@/features/teacher/ClassDetailPage'
import { StudentHome } from '@/features/student/StudentHome'
import { StudentClassPage } from '@/features/student/StudentClassPage'
import { StudyPage } from '@/features/study/StudyPage'
import { BoxesPage } from '@/features/boxes/BoxesPage'
import { PosSortPage } from '@/features/sort/PosSortPage'
import { SpeedPage } from '@/features/speed/SpeedPage'
import { GroupsPage } from '@/features/groups/GroupsPage'
import { LeaderboardPage } from '@/features/points/LeaderboardPage'
import { YardPage } from '@/features/points/YardPage'
import { HandInPage } from '@/features/homework/HandInPage'
import { SelfWorkPage } from '@/features/self/SelfWorkPage'
import { SharedReportPage } from '@/features/reports/SharedReportPage'
import { StudentRecordPage } from '@/features/record/StudentRecordPage'
import { TestPage } from '@/features/tests/TestPage'
import { RoomEntryPage } from '@/features/tests/RoomEntryPage'
import { RoomBoardPage } from '@/features/tests/RoomBoardPage'
import { TermsPage } from '@/features/legal/TermsPage'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function RequireAuth({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const location = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <>{children}</>
}

function GuestOnly({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const location = useLocation()
  // Logged in (or just logged in): go where ?next= asked, not always home.
  return user ? <Navigate to={safeNext(new URLSearchParams(location.search).get('next'))} replace /> : <>{children}</>
}

function Home() {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'teacher' ? <TeacherHome /> : <StudentHome />
}

/** Same URL for both roles: the teacher manages the class, a student studies in it. */
function ClassPage() {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'teacher' ? <ClassDetailPage /> : <StudentClassPage />
}

function StudentOnly({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'student' ? <>{children}</> : <Navigate to="/app" replace />
}

function TeacherOnly({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'teacher' ? <>{children}</> : <Navigate to="/app" replace />
}

function Root() {
  const { booting, boot, clear } = useAuthStore()
  useEffect(() => {
    setOnSessionLost(() => { clear(); queryClient.clear() })
    void boot()
  }, [boot, clear])
  if (booting) return <Spinner label="Đang mở app..." />
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><TeacherRegisterPage /></GuestOnly>} />
      <Route path="/join" element={<JoinPage />} />
      {/* What a login card's QR opens (token after "#", never sent to a server). */}
      <Route path="/the" element={<CardLoginPage />} />
      {/* The code projected for a test in class (digits after "#"). */}
      <Route path="/thi" element={<RoomEntryPage />} />
      {/* A parent's private link (no account): outside the login, nothing else of the app. */}
      <Route path="/phieu/:token" element={<SharedReportPage />} />
      <Route path="/dieu-khoan" element={<TermsPage />} />
      <Route path="/app" element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route index element={<Home />} />
        <Route path="classes/:id" element={<ClassPage />} />
        <Route path="classes/:id/study" element={<StudentOnly><StudyPage /></StudentOnly>} />
        <Route path="classes/:id/sort" element={<StudentOnly><PosSortPage /></StudentOnly>} />
        <Route path="classes/:id/speed" element={<StudentOnly><SpeedPage /></StudentOnly>} />
        <Route path="classes/:id/homework/:assignmentId" element={<StudentOnly><HandInPage /></StudentOnly>} />
        <Route path="classes/:id/self-work" element={<StudentOnly><SelfWorkPage /></StudentOnly>} />
        <Route path="classes/:id/tests/:testId" element={<StudentOnly><TestPage /></StudentOnly>} />
        <Route path="classes/:id/tests/:testId/phong" element={<TeacherOnly><RoomBoardPage /></TeacherOnly>} />
        {/* Both roles: students see their class's board, the teacher also projects it (?tv=1). */}
        <Route path="classes/:id/leaderboard" element={<LeaderboardPage />} />
        <Route path="classes/:id/yard" element={<YardPage />} />
        <Route path="classes/:id/students/:studentId" element={<StudentRecordPage />} />
        <Route path="classes/:id/groups" element={<StudentOnly><GroupsPage /></StudentOnly>} />
        <Route path="boxes" element={<StudentOnly><BoxesPage /></StudentOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Root />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
