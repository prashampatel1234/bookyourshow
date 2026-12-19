"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { Button } from "@/components/ui/Button";

interface State {
  error: Error | null;
}

/** Catches render errors and offers a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-dvh bg-ground text-ink">
        <BoardNotice lines={["Technical", "fa*u*lt"]} title="Something went wrong">
          <p>{this.state.error.message || "This page stopped working. Try again, or refresh it."}</p>
          <Button onClick={() => this.setState({ error: null })}>Try again</Button>
        </BoardNotice>
      </div>
    );
  }
}
