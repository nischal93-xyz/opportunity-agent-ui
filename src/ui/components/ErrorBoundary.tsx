import { AlertTriangle } from "lucide-react";
import { Component, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto w-full max-w-xl p-6">
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Something broke</AlertTitle>
          <AlertDescription>
            <p>{this.props.label ?? "This part of the page"} hit an error. Your chats are saved in this browser.</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => this.setState({ error: null })}>Try again</Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }
}
