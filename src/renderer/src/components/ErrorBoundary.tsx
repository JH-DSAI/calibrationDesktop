/**
 * ErrorBoundary — catches uncaught render errors in the renderer tree and
 * (a) shows a static recovery card to the user, (b) forwards the error to the
 * main process for inclusion in `main.log` (T-02-07).
 *
 * Why class-based: React error boundaries require a class component with either
 * `getDerivedStateFromError` or `componentDidCatch`. There is no hook API for
 * this as of React 18.
 *
 * UI-10: copy is English-only and matches UI-SPEC banner palette + typography.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    // T-02-07: forward to main-process electron-log via the shell bridge.
    if (typeof window !== "undefined" && window.api?.shell?.logError) {
      window.api.shell.logError(error.message, error.stack);
    }
  }

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="m-6 max-w-xl rounded-md border border-red-300 bg-red-50 p-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500"
            aria-hidden="true"
          />
          <div>
            <h2 className="font-display text-lg font-semibold text-gray-900">
              Something went wrong.
            </h2>
            <p className="mt-1 font-sans text-sm text-gray-700">
              Please restart the app.
            </p>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
