import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** A component that the start does not carry, for an `OptionalPart`. Without a connection there is none. */
export function lazyPart<Props extends object>(load: () => Promise<ComponentType<Props>>): LazyExoticComponent<ComponentType<Props>> {
  return lazy(() =>
    load().then(
      (part) => ({ default: part }),
      (): { readonly default: ComponentType<Props> } => ({ default: () => null }),
    ),
  );
}
