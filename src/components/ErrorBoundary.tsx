import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while syncing with JK ESPORTS servers.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = parsed.error;
        }
      } catch {
        friendly = this.state.message;
      }

      return (
        <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#141418] border border-zinc-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-500">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="font-display text-2xl font-bold tracking-wide">Action Interrupted</h2>
            </div>
            <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            <button
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
            >
              <RotateCw className="w-4 h-4" />
              Reload JK ESPORTS
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
