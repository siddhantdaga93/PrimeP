// If a screen crashes while drawing, React unmounts everything and the rep is left
// with a blank white page and no idea what happened to the quote they were on.
// This shows a plain page instead. The quote itself is autosaved as they type, so
// reloading brings it back.
import { Component, type ReactNode } from "react";

type State = { failed: boolean };

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // eslint-disable-next-line no-console
    console.error("screen crashed:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash-page" role="alert">
        <h1>Something went wrong</h1>
        <ul>
          <li>Your quote is saved on this computer.</li>
          <li>Reload the page to carry on.</li>
        </ul>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
