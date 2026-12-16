import { Link } from 'react-router-dom'
import { AuthShell } from '@/components/ui'
import { C } from '@/constants/colors'
import { TERMS, TERMS_DATE } from '@/constants/terms'

/** /dieu-khoan — public, linked under the parent sign-up button (opens in a new tab: the form stays). */
export function TermsPage() {
  return (
    <AuthShell title="Điều khoản sử dụng" subtitle={`Cập nhật ${TERMS_DATE}`}>
      <div className="space-y-4" style={{ color: C.ink }} data-testid="terms">
        {TERMS.map((s) => (
          <section key={s.title} className="space-y-1">
            <h2 className="font-black">{s.title}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </section>
        ))}
      </div>
      <Link to="/app" className="text-sm font-extrabold" style={{ color: C.brand }}>← Về Sổ Từ</Link>
    </AuthShell>
  )
}
