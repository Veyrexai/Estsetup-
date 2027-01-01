import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  {
    children: React.ReactNode;
    onReportError?: (surface: string, errorCode: string, message: string) => void;
  },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('ESTSETUP ErrorBoundary caught:', error);
    try {
      this.props.onReportError?.(
        'workspace_render',
        'REACT_RENDER_ERROR',
        error?.message || 'Unexpected rendering error'
      );
    } catch {
      // Never throw inside error reporting
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E4E7EB] rounded-xl p-6">
            <h1 className="text-lg font-semibold text-[#111318]">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#4E5663] leading-relaxed">
              ESTSETUP encountered an error while rendering this view. Your saved records are safe.
            </p>
            <p className="mt-3 text-xs font-mono text-[#6E7785] bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg p-3 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
