import { Component, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="m-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-sm">
        <div className="label">Something broke</div>
        <p className="mt-2 text-[var(--fg)]">{this.props.label ?? "This part of the page"} hit an error. Your chats are saved in this browser.</p>
        <button className="mt-4 rounded-full bg-[var(--accent)] px-4 py-2 text-[var(--accent-fg)]" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
