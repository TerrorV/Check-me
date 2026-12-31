import { useId, type ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

interface DayCardProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** One question of the day with its answer. */
export function DayCard({ title, children }: DayCardProps) {
  const id = useId();
  return (
    <Paper variant="outlined" component="section" aria-labelledby={id} sx={{ p: 2, minWidth: 0 }}>
      <Stack spacing={1.5} sx={{ alignItems: 'stretch' }}>
        <Typography id={id} variant="h6" component="h2">
          {title}
        </Typography>
        {children}
      </Stack>
    </Paper>
  );
}

interface DayRowProps {
  readonly name: string;
  /** Where the name leads. */
  readonly href?: string;
  /** Beside the name: an amount, or a button. */
  readonly end?: ReactNode;
  /** Below it, a line each. */
  readonly notes?: readonly string[];
}

/** One product or material; to be used in a `DayRows`. */
export function DayRow({ name, href, end, notes = [] }: DayRowProps) {
  return (
    <Stack component="li" direction="row" spacing={1.5} sx={{ pt: href === undefined ? 1 : 0, pb: 1, alignItems: 'center', justifyContent: 'space-between', '&:not(:last-of-type)': { borderBottom: '1px solid', borderColor: 'divider' } }}>
      <Stack sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {/* A link is as high as a finger. */}
        <Typography
          component={href === undefined ? 'span' : 'a'}
          href={href}
          sx={{ color: 'inherit', fontWeight: 500, ...(href !== undefined && { display: 'flex', alignItems: 'flex-end', alignSelf: 'flex-start', minHeight: 48, minWidth: 48 }) }}
        >
          {name}
        </Typography>
        {notes.map((note) => (
          <Typography key={note} component="span" variant="body2" color="text.secondary">
            {note}
          </Typography>
        ))}
      </Stack>
      {end !== undefined && (
        <Typography component="div" sx={{ flex: '0 0 auto', maxWidth: '55%', textAlign: 'end' }}>
          {end}
        </Typography>
      )}
    </Stack>
  );
}

export function DayRows({ children }: { readonly children: ReactNode }) {
  return (
    <Stack component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
      {children}
    </Stack>
  );
}
