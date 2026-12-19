import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Card } from './ui';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F5F0] dark:bg-[#0D161D] flex items-center justify-center p-6">
          <Card className="max-w-md w-full" padding="lg">
            <h1 className="font-display text-xl font-semibold text-[#15232D] dark:text-[#F1F5F8]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#334155] dark:text-[#CAD6E0] leading-relaxed">
              Arthly encountered an unexpected error while loading your workspace.
            </p>
            <div className="mt-5 flex justify-end">
              <Button onClick={() => window.location.reload()}>Reload Workspace</Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
