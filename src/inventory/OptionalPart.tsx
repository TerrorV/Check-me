import { Component, Suspense, type ReactNode } from 'react';

/** What failed to load leaves the rest of the page alone. */
class WithoutFailure extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/** For a part of a page with the texts of "Insights", which load with it: nothing shows until they are there, or without them. */
export function OptionalPart({ children }: { readonly children: ReactNode }) {
  return (
    <WithoutFailure>
      <Suspense fallback={null}>{children}</Suspense>
    </WithoutFailure>
  );
}
