import { CircleAlert, X } from 'lucide-react'
import {
  createContext,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { formatMoney } from '../format'
import { type Key, useI18n } from '../i18n'

const EXIT_MS = 200

/** A form in a native dialog: it traps focus, closes with Escape and gives focus back. */
export function Sheet({
  title,
  headerExtra,
  onClose,
  children,
}: {
  title: string
  headerExtra?: ReactNode
  onClose: () => void
  children: (close: () => void) => ReactNode
}) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const close = () => dialog.current?.close()
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={titleId}
      onClose={(event) => {
        if (event.target === dialog.current) setTimeout(onClose, EXIT_MS)
      }}
    >
      <div className="flex max-h-[92dvh] flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-surface py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <h2 id={titleId} className="min-w-0 text-xl font-semibold wrap-break-word">
              {title}
            </h2>
            {headerExtra}
          </div>
          <button type="button" className="btn btn-icon btn-quiet shrink-0" onClick={close}>
            <X size={20} aria-hidden />
            <span className="sr-only">{t('close')}</span>
          </button>
        </header>
        {children(close)}
      </div>
    </dialog>
  )
}

type FieldInput = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: (input: FieldInput) => ReactNode
}) {
  const id = useId()
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ')
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({
        id,
        ...(error && { 'aria-invalid': true as const }),
        ...(described && { 'aria-describedby': described }),
      })}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-out">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Moves to the first field with a mistake, once the messages are on screen. */
export function focusFirstMistake(form: HTMLFormElement) {
  requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
}

export function Check({
  label,
  hint,
  ...input
}: { label: ReactNode; hint?: string } & Omit<ComponentProps<'input'>, 'type'>) {
  const id = useId()
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-accent"
          aria-describedby={hint && id}
          {...input}
        />
        <span className="min-w-0 wrap-break-word">{label}</span>
      </label>
      {hint && (
        <p id={id} className="ps-8 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-lg bg-out-soft p-3 font-medium">
      <CircleAlert size={20} className="mt-0.5 shrink-0 text-out" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  )
}

export function Empty({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="panel flex flex-col items-center gap-1 px-4 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="max-w-prose text-muted">{hint}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

/** Shows loading or a problem until there is data. */
export function Waiting({ error, retry }: { error: unknown; retry: () => void }) {
  const { t, explain } = useI18n()
  if (!error) return <p className="py-10 text-center text-muted">{t('loading')}</p>
  return (
    <div className="flex flex-col items-center gap-4 py-10">
      <Problem>{explain(error)}</Problem>
      <button type="button" className="btn btn-quiet" onClick={retry}>
        {t('retry')}
      </button>
    </div>
  )
}

export function Money({ paise, className = '' }: { paise: number; className?: string }) {
  return <span className={`whitespace-nowrap ${className}`}>{formatMoney(paise)}</span>
}

export function Balance({ paise, className = '' }: { paise: number; className?: string }) {
  const { t } = useI18n()
  return (
    <span className="inline-flex flex-col">
      <Money paise={paise} className={className} />
      {paise < 0 && (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-out">
          <CircleAlert size={16} aria-hidden />
          {t('below_zero')}
        </span>
      )}
    </span>
  )
}

const ToastContext = createContext<(key: Key) => void>(() => {})

/** One line that confirms what just happened. Problems are shown where they occur instead. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [message, setMessage] = useState<Key | null>(null)
  const timer = useRef(0)
  const show = useCallback((key: Key) => {
    clearTimeout(timer.current)
    setMessage(key)
    timer.current = window.setTimeout(() => setMessage(null), 4000)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-20 flex justify-center md:inset-x-8 md:bottom-6 md:justify-end"
      >
        {message && (
          <p className="rounded-lg border border-line bg-surface px-4 py-3 font-medium shadow-lg shadow-ink/10">{t(message)}</p>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
