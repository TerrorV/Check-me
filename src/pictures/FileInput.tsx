import { useEffect, useRef, type RefObject } from 'react';

interface FileInputProps {
  /** To open it with `click()`. */
  readonly ref: RefObject<HTMLInputElement | null>;
  readonly label: string;
  /** Opens the camera, where there is one, instead of the files. */
  readonly camera?: boolean;
  readonly onPicked: (file: File) => Promise<void>;
  /** The user came back without a picture. Browsers before 2023 do not tell. */
  readonly onNone: () => void;
}

/** The hidden field behind a button that takes or chooses a picture. */
export function FileInput({ ref, label, camera = false, onPicked, onNone }: FileInputProps) {
  const latestOnNone = useRef(onNone);
  useEffect(() => {
    latestOnNone.current = onNone;
  });
  useEffect(() => {
    const input = ref.current;
    const tell = (): void => latestOnNone.current();
    input?.addEventListener('cancel', tell); // React has no event for it on a field
    return () => input?.removeEventListener('cancel', tell);
  }, [ref]);

  return (
    <input
      ref={ref}
      type="file"
      hidden
      accept="image/*"
      capture={camera ? 'environment' : undefined}
      aria-label={label}
      onChange={(event) => {
        const input = event.target;
        const file = input.files?.[0];
        if (file !== undefined) {
          void onPicked(file).finally(() => (input.value = '')); // so that the same file can be chosen again
        }
      }}
    />
  );
}
