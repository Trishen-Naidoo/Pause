import { Component, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Pause UI error:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface border border-line rounded-3xl p-8 text-center space-y-4">
            <h1 className="font-serif text-2xl font-medium tracking-tight">
              Something went wrong
            </h1>
            <p className="text-sm text-ink-secondary">
              Pause hit an unexpected problem. Reload the page to try again — your saved account data is safe.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[46px] px-6 rounded-xl bg-pine hover:bg-pine-hover text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Reload Pause
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
