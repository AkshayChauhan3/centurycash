import { Component, type ReactNode } from 'react'

type State = { hasError: boolean; message: string }

/** Prevents any unexpected runtime error from rendering a blank white screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error' }
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-semibold text-ink">Something went wrong</h1>
        <p className="rounded-lg bg-out-soft px-4 py-3 text-sm text-out">{this.state.message}</p>
        <button
          type="button"
          className="btn btn-main"
          onClick={() => window.location.reload()}
        >
          Reload page
        </button>
      </main>
    )
  }
}
