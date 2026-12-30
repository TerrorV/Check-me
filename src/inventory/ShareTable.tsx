import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

export interface ShareRow {
  readonly key: string;
  readonly name: string;
  /** How much of the whole it is, from 0 to 1. */
  readonly share: number;
  readonly text: string;
}

interface ShareTableProps {
  readonly titleId: string;
  /** Over the names, and over the amounts. */
  readonly columns: readonly [string, string];
  readonly rows: readonly ShareRow[];
}

/** Names with an amount, each with a bar for how much of the whole it is. */
export function ShareTable({ titleId, columns, rows }: ShareTableProps) {
  return (
    <Box
      component="table"
      aria-labelledby={titleId}
      sx={{ width: '100%', borderSpacing: 0, typography: 'body2', '& th, & td': { p: 0, pb: 1, fontWeight: 'inherit', verticalAlign: 'baseline' } }}
    >
      <thead>
        <Box component="tr" sx={{ color: 'text.secondary' }}>
          <Box component="th" scope="col" sx={{ textAlign: 'start' }}>
            {columns[0]}
          </Box>
          <Box component="th" scope="col" sx={{ textAlign: 'end' }}>
            {columns[1]}
          </Box>
        </Box>
      </thead>
      <tbody>
        {rows.map(({ key, name, share, text }) => (
          <tr key={key}>
            <Box component="th" scope="row" sx={{ width: '100%', textAlign: 'start', overflowWrap: 'anywhere' }}>
              {name}
              <Box component="svg" aria-hidden width="100%" height={8} sx={(theme) => ({ display: 'block', fill: '#257de0', ...theme.applyStyles('dark', { fill: '#338ced' }) })}>
                <rect width={`${Math.min(1, Math.max(0, share)) * 100}%`} height="100%" rx={2} />
              </Box>
            </Box>
            <Typography component="td" variant="body2" sx={{ '&&': { pl: 2 }, whiteSpace: 'nowrap', textAlign: 'end' }}>
              {text}
            </Typography>
          </tr>
        ))}
      </tbody>
    </Box>
  );
}
