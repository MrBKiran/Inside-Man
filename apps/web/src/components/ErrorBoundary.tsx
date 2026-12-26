import { Component, type ReactNode } from 'react';
import { Message } from './ui.js';

/** A drawing fault must not leave a blank page: the seat is stored, so reloading returns to it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Message title="Something went wrong on this screen">
        <p>Your seat and the match are safe. Reload to carry on.</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </Message>
    );
  }
}
