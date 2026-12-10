import { Component, type ReactNode } from 'react'
import { uk } from '../../i18n/uk'

/** Catches a crash on any screen, so the user sees a way out instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean; reason: string }> {
  state = { crashed: false, reason: '' }

  static getDerivedStateFromError(error: unknown) {
    return { crashed: true, reason: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <main className="screen centred">
        <h1>{uk.crash.title}</h1>
        <p className="muted">{uk.crash.hint}</p>
        <p className="muted">{this.state.reason}</p>
        <button
          type="button"
          className="btn pri"
          onClick={() => {
            location.hash = '#/'
            location.reload()
          }}
        >
          {uk.crash.reload}
        </button>
      </main>
    )
  }
}
