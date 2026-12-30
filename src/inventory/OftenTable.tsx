import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useInsightsTexts } from './insightsTexts';
import type { Bought } from './trends';

interface OftenTableProps {
  readonly titleId: string;
  readonly products: readonly Bought[];
  /** How many weeks were looked at. */
  readonly weeks: number;
}

/** What was bought in the most weeks, each with a bar for how many of them. */
export function OftenTable({ titleId, products, weeks }: OftenTableProps) {
  const t = useInsightsTexts();
  return (
    <Box
      component="table"
      aria-labelledby={titleId}
      sx={{ width: '100%', borderSpacing: 0, typography: 'body2', '& th, & td': { p: 0, pb: 1, fontWeight: 'inherit', verticalAlign: 'baseline' } }}
    >
      <thead>
        <Box component="tr" sx={{ color: 'text.secondary' }}>
          <Box component="th" scope="col" sx={{ textAlign: 'start' }}>
            {t('insights.often.product')}
          </Box>
          <Box component="th" scope="col" sx={{ textAlign: 'end' }}>
            {t('insights.often.weeks')}
          </Box>
        </Box>
      </thead>
      <tbody>
        {products.map(({ name, weeks: count }) => (
          <tr key={name}>
            <Box component="th" scope="row" sx={{ width: '100%', textAlign: 'start', overflowWrap: 'anywhere' }}>
              {name}
              <Box component="svg" aria-hidden width="100%" height={8} sx={(theme) => ({ display: 'block', fill: '#257de0', ...theme.applyStyles('dark', { fill: '#338ced' }) })}>
                <rect width={`${(count / weeks) * 100}%`} height="100%" rx={2} />
              </Box>
            </Box>
            <Typography component="td" variant="body2" sx={{ '&&': { pl: 2 }, whiteSpace: 'nowrap', textAlign: 'end' }}>
              {t('insights.often.count', { count, all: weeks })}
            </Typography>
          </tr>
        ))}
      </tbody>
    </Box>
  );
}
