import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
  full?: boolean
  label?: string
}
interface State {
  error: Error | null
  key: number
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: 0 }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep a trace for debugging without spamming the console in normal use.
    ;(window as unknown as { __codeatlasLastError?: unknown }).__codeatlasLastError = { error, info }
  }

  reset = () => this.setState((s) => ({ error: null, key: s.key + 1 }))

  render() {
    if (!this.state.error) return <div key={this.state.key} className="contents">{this.props.children}</div>
    if (this.props.full) {
      return (
        <div className="flex h-full min-h-screen items-center justify-center bg-ink-950 p-8">
          <div className="glass max-w-md rounded-2xl p-8 text-center">
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
            <h2 className="mt-4 text-lg font-semibold text-white">Something went sideways</h2>
            <p className="mt-2 text-sm text-slate-400">The view hit an unexpected error. Your analysis is safe.</p>
            <div className="mt-6 flex justify-center gap-2">
              <button className="btn-outline" onClick={this.reset}>
                <RotateCcw className="h-4 w-4" /> Try again
              </button>
              <a className="btn-primary" href="/">Back to home</a>
            </div>
          </div>
        </div>
      )
    }
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <AlertTriangle className="h-6 w-6 text-amber-400" />
        <div className="text-sm text-slate-300">{this.props.label ?? 'This panel'} hit a snag.</div>
        <button className="btn-outline text-xs" onClick={this.reset}>
          <RotateCcw className="h-3.5 w-3.5" /> Reload panel
        </button>
      </div>
    )
  }
}
