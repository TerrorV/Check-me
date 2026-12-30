import Box from '@mui/material/Box';
import { useTexts } from '../i18n/context';
import type { Batch } from './client';
import { describeBatchCost } from './costFormat';
import { useInsightsTexts } from './insightsTexts';

/** Under what a batch was: what it cost, what failed included. For an `OptionalPart`. */
export function BatchCost({ batch }: { readonly batch: Batch }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  return (
    <Box component="p" sx={{ m: 0, mt: 0.5 }}>
      {describeBatchCost(batch, texts, t).join(' ')}
    </Box>
  );
}
