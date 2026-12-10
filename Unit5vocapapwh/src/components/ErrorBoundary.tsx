import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#DCE1E8] p-8">
            <p className="font-mono text-xs text-[#B91C1C] mb-2">Application Recovery</p>
            <h1 className="font-serif text-2xl font-semibold mb-3">
              Something interrupted the workspace
            </h1>
            <p className="text-sm text-[#475569] mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors"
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
