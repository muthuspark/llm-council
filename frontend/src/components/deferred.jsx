import { Component, lazy, Suspense } from "react";

class ToolBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div role="alert">
        <p>This part of the workspace could not open. Reload to try again. Saved conversations remain on your local server.</p>
        <button className="secondary-button" onClick={() => window.location.reload()}>Reload workspace</button>
      </div>;
    }
    return this.props.children;
  }
}

export function deferred(load, name = "default") {
  const Tool = lazy(() => load().then(module => ({ default: module[name] })));
  return function DeferredTool(props) {
    return <ToolBoundary>
      <Suspense fallback={<p className="tool-loading" role="status">Loading workspace tools…</p>}>
        <Tool {...props} />
      </Suspense>
    </ToolBoundary>;
  };
}
