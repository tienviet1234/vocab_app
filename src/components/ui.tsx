import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import { C, APP_NAME } from '@/constants/colors'

type BtnKind = 'primary' | 'ghost' | 'danger' | 'soft'

const BTN_STYLE: Record<BtnKind, { background: string; color: string; border: string }> = {
  primary: { background: C.brand, color: C.white, border: C.brand },
  soft: { background: C.brandSoft, color: C.brand, border: C.brandSoft },
  ghost: { background: C.white, color: C.ink, border: C.line },
  danger: { background: C.white, color: C.danger, border: C.dangerSoft },
}

/**
 * `hop`: the screen's ONE main call-to-action ("Bắt đầu", "Học … từ") gives a small hop every
 * few seconds (business/motion.ts rule 1). Primary buttons sit on a darker edge they press into.
 */
export function Btn({
  kind = 'primary', size = 'md', hop = false, className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind; size?: 'sm' | 'md' | 'lg'; hop?: boolean }) {
  const pad = size === 'sm' ? 'px-3 py-1.5 text-sm' : size === 'lg' ? 'px-6 py-3.5 text-lg' : 'px-4 py-2.5 text-base'
  const raised = kind === 'primary'
  return (
    <button
      type="button"
      {...rest}
      style={{ ...BTN_STYLE[kind], borderWidth: 2, borderStyle: 'solid', ['--btn-edge' as string]: C.brandDark, ...rest.style }}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold transition
        hover:brightness-[0.95] disabled:cursor-not-allowed disabled:opacity-50 ${raised ? 'btn-3d' : 'active:translate-y-px'} ${hop ? 'btn-hop' : ''} ${pad} ${className}`}
    >
      {children}
    </button>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    // data-card: a stable hook for the browser scenarios (styling classes change with the design).
    <div data-card="" className={`rounded-[28px] p-5 ${className}`} style={{ background: C.white, border: `2px solid ${C.line}` }}>
      {children}
    </div>
  )
}

export function Field({
  label, hint, error, ref, ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null; ref?: Ref<HTMLInputElement> }) {
  // Hint/error are linked with aria-describedby, NOT put inside the <label>:
  // inside the label they became part of the field's accessible name.
  const id = useId()
  const noteId = `${id}-note`
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-bold" style={{ color: C.ink }}>{label}</label>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        {...rest}
        className={`w-full rounded-2xl px-4 py-3 text-base outline-none transition focus:ring-4 ${rest.className ?? ''}`}
        style={{
          border: `2px solid ${error ? C.danger : C.line}`,
          color: C.ink,
          background: C.white,
          ['--tw-ring-color' as string]: C.brandSoft,
        }}
      />
      {error ? (
        <span id={noteId} className="block text-sm font-semibold" style={{ color: C.danger }}>{error}</span>
      ) : hint ? (
        <span id={noteId} className="block text-sm" style={{ color: C.muted }}>{hint}</span>
      ) : null}
    </div>
  )
}

/** Multi-line twin of Field (homework instructions, written work, the teacher's comment). */
export function TextArea({
  label, hint, error, ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const id = useId()
  const noteId = `${id}-note`
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-bold" style={{ color: C.ink }}>{label}</label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        {...rest}
        className={`w-full rounded-2xl px-4 py-3 text-base outline-none transition focus:ring-4 ${rest.className ?? ''}`}
        style={{ border: `2px solid ${error ? C.danger : C.line}`, color: C.ink, background: C.white, ['--tw-ring-color' as string]: C.brandSoft }}
      />
      {error ? (
        <span id={noteId} className="block text-sm font-semibold" style={{ color: C.danger }}>{error}</span>
      ) : hint ? (
        <span id={noteId} className="block text-sm" style={{ color: C.muted }}>{hint}</span>
      ) : null}
    </div>
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const style = kind === 'error'
    ? { background: C.dangerSoft, color: C.danger }
    : kind === 'success'
      ? { background: C.mintSoft, color: C.mint }
      : { background: C.sunSoft, color: C.ink }
  return <div role={kind === 'error' ? 'alert' : 'status'} className="rounded-2xl px-4 py-3 text-sm font-semibold" style={style}>{children}</div>
}

/** A whole page that could not open: what happened, an optional next step, and a way back. */
export function PageError({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="space-y-3" data-testid="page-error">
      <Alert>{children}</Alert>
      {hint && <p className="px-1 text-sm font-semibold" style={{ color: C.muted }}>{hint}</p>}
      <Link to="/app" className="inline-block rounded-2xl px-4 py-2.5 font-extrabold hover:brightness-[0.95]" style={{ background: C.brandSoft, color: C.brand }}>
        ← Về trang chính
      </Link>
    </div>
  )
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <img src="/icon.svg" width={size} height={size} alt="" />
      <span className="font-black tracking-tight" style={{ color: C.ink, fontSize: size * 0.55 }}>{APP_NAME}</span>
    </span>
  )
}

export function Spinner({ label = 'Đang tải...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12" style={{ color: C.muted }}>
      <span className="h-6 w-6 animate-spin rounded-full border-4" style={{ borderColor: C.brandSoft, borderTopColor: C.brand }} />
      <span className="font-semibold">{label}</span>
    </div>
  )
}

/** Centered card layout for the login / register / join screens. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10" style={{ background: C.bg }}>
      <div className="w-full max-w-md space-y-6">
        <div className="text-center"><Logo size={48} /></div>
        <Card className="space-y-5 p-6 sm:p-8">
          <div className="space-y-1">
            <h1 className="text-2xl font-black" style={{ color: C.ink }}>{title}</h1>
            {subtitle && <p style={{ color: C.muted }}>{subtitle}</p>}
          </div>
          {children}
        </Card>
      </div>
    </div>
  )
}
