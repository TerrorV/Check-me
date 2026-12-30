import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import TrendingDownRounded from '@mui/icons-material/TrendingDownRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from './client';
import { ForecastRow } from './ForecastRow';
import { isEstimated, isSoon } from './forecast';
import { InventoryLine, type LineState } from './InventoryLine';
import { wantsQuestions } from './questions';
import { inventoryHash } from './route';
import type { HouseholdList } from './shoppingList';
import { StillHaveQuestion } from './StillHaveQuestion';
import { useOutlook } from './useOutlook';

/** More are on the page. */
const mostShown = 3;

interface RunningOutLineProps {
  readonly api: InventoryApi;
  readonly householdId: string;
  /** Null while they are not known. */
  readonly lists: readonly HouseholdList[] | null;
  readonly line: LineState;
}

/**
 * What probably runs out within seven days and is on no list yet, and the question of the day (PLAN.md D33). When there is
 * neither, or that cannot be found out, there is no line and no message.
 */
export function RunningOutLine({ api, householdId, lists, line }: RunningOutLineProps) {
  const { t } = useTexts();
  const outlook = useOutlook(api, lists, isSoon, line.notify);
  if (outlook.load.kind !== 'ready') {
    return null;
  }
  const { items } = outlook.load.outlook;
  const ask = wantsQuestions(householdId) ? outlook.load.outlook.ask : null;
  const soon = items.filter((item) => isSoon(item) && !outlook.isListed(item));
  if (soon.length === 0) {
    return (
      ask !== null && (
        <InventoryLine id="running-out" icon={<TrendingDownRounded color="action" />} title={t('inventory.forecast.ask', { name: ask.name })} {...line}>
          <StillHaveQuestion ask={ask} outlook={outlook} labelledBy="running-out" />
        </InventoryLine>
      )
    );
  }
  const shown = soon.slice(0, mostShown);
  return (
    <InventoryLine id="running-out" icon={<TrendingDownRounded color="action" />} title={t('inventory.forecast.title')} count={soon.length} {...line}>
      <List disablePadding aria-labelledby="running-out">
        {shown.map((item, i) => (
          <ForecastRow key={item.key} item={item} outlook={outlook} canBeEnough divider={i < shown.length - 1} />
        ))}
      </List>
      <Box sx={{ px: 1, pb: 0.5 }}>
        <Button href={inventoryHash('forecast')}>{t('inventory.useSoon.all', { count: items.filter(isEstimated).length })}</Button>
      </Box>
      {ask !== null && (
        <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
          <StillHaveQuestion ask={ask} outlook={outlook} />
        </Box>
      )}
    </InventoryLine>
  );
}
