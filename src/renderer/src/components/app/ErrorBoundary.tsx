import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches rendering errors so a bug shows a recoverable screen instead of a
 * blank window. The error is also logged to the developer console.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('DinoDB: rendering error', error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-bg p-8 text-center">
        <h1 className="text-base font-semibold text-label">Something went wrong</h1>
        <p className="max-w-md text-xs text-label-secondary">
          DinoDB hit an unexpected error. Reload the window to continue; open tabs will be closed.
          If this keeps happening, please report it with Help → Report an Issue.
        </p>
        <pre className="max-h-40 max-w-xl overflow-auto rounded-field border border-border bg-surface p-2 text-left text-caption text-label-tertiary">
          {error.message}
        </pre>
        <button
          type="button"
          className="rounded-field bg-accent px-3 py-1 text-xs font-medium text-white hover:bg-accent-hover"
          onClick={() => void window.api.reopenWindow().catch(() => window.location.reload())}
        >
          Reload
        </button>
      </div>
    );
  }
}
