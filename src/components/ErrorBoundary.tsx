import React from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let display = error.message || 'Something went wrong.';
    try {
      const parsed = JSON.parse(display);
      if (parsed && parsed.error) {
        display = parsed.error.includes('Quota exceeded')
          ? 'Daily database quota has been reached. Quota resets at midnight Pacific time.'
          : `Sync issue: ${parsed.error}`;
      }
    } catch {
      // plain string error
    }
    return { hasError: true, message: display };
  }

  componentDidCatch(error: Error) {
    console.error('Study Buddy AI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center liquid-canvas px-6">
          <div className="max-w-md w-full liquid-glass rounded-[26px] p-8 text-center">
            <h1 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Something interrupted your session
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Study Buddy
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
