import { Component } from "react";
import { isNewVersionError, reloadForNewVersion } from "../utils/newVersion";

/**
 * Last safety net: instead of a blank white page, a crash shows a short
 * message with Reload. If the cause is an update published while the page was
 * open, it reloads by itself once.
 */
export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, reloading: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error("App crashed:", error);
    if (isNewVersionError(error) && reloadForNewVersion()) this.setState({ reloading: true });
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    const update = isNewVersionError(error);
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-6">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
          <h1 className="text-lg font-bold text-slate-900">
            {reloading ? "Updating…" : update ? "A new version is ready" : "Something went wrong"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {update
              ? "The portal was updated. Tap Reload to open the new version. Nothing you saved is lost."
              : "Please tap Reload. If it happens again, send a screenshot of this screen to the admin."}
          </p>
          {!update && error?.message ? (
            <p className="mt-3 break-words rounded-lg bg-slate-50 px-3 py-2 text-left text-xs text-slate-500">{String(error.message).slice(0, 200)}</p>
          ) : null}
          <div className="mt-5 grid gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-blue-600 px-4 py-3 text-base font-semibold text-white hover:bg-blue-700"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Go to home page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
