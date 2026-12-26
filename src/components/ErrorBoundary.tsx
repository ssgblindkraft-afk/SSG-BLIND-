import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let parsedDisplay = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          parsedDisplay = `${parsed.operationType?.toUpperCase() || 'FIRESTORE'} error on ${parsed.path || 'database'}: ${parsed.error}`;
        }
      } catch {
        // Keep original string if not JSON
      }

      return (
        <div className="min-h-screen bg-[#F6F7F8] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E5E9] rounded-xl p-8 shadow-sm">
            <h2 className="text-lg font-semibold text-[#11161D] mb-2">
              Workspace Error Encountered
            </h2>
            <p className="text-sm text-[#525C68] mb-5 leading-relaxed">
              The application caught an error while communicating with the workspace backend.
            </p>
            <div className="bg-[#F6F7F8] border border-[#E2E5E9] rounded-lg p-3 mb-6 font-mono text-xs text-[#B91C1C] break-words">
              {parsedDisplay}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#11161D] hover:bg-[#1E2631] rounded-lg transition-colors cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
