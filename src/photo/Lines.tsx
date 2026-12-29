import Stack from '@mui/material/Stack';

/** Sentences that belong together, each on a line of its own. */
export function Lines({ lines }: { readonly lines: readonly string[] }) {
  return (
    <Stack spacing={0.5}>
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </Stack>
  );
}
