import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import AddRounded from '@mui/icons-material/AddRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import { useTexts } from '../i18n/context';
import type { ItemForecast } from './client';
import { describeReason, describeWhen, isEstimated } from './forecast';
import { stockItemHash } from './route';
import type { OutlookActions } from './useOutlook';

interface ForecastRowProps {
  readonly item: ItemForecast;
  readonly outlook: OutlookActions;
  /** "Still enough" is for what would run out soon. */
  readonly canBeEnough: boolean;
  readonly divider: boolean;
}

/** What runs out: when that is, why it is thought, and what can be done about it. */
export function ForecastRow({ item, outlook, canBeEnough, divider }: ForecastRowProps) {
  const texts = useTexts();
  const { t } = texts;
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { name, itemId } = item;
  const left = outlook.load.kind === 'ready' && itemId !== null ? outlook.load.outlook.left.get(itemId) : undefined;
  const isListed = outlook.isListed(item);
  const text = (
    <ListItemText
      primary={name}
      secondary={
        <>
          {[isEstimated(item) ? describeWhen(item, texts) : '', describeReason(item, left, texts)]
            .filter((line) => line !== '')
            .map((line) => (
              <Box key={line} component="span" sx={{ display: 'block' }}>
                {line}
              </Box>
            ))}
        </>
      }
      sx={{ overflowWrap: 'anywhere' }}
    />
  );
  return (
    <ForecastEntry itemId={itemId} text={text} divider={divider} aside={
      <IconButton aria-label={t('documents.options', { name })} aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)} sx={{ mt: 0.5, mr: 1 }}>
        <MoreVertRounded />
      </IconButton>
    }>
      {outlook.hasList && (
        <Button
          disabled={isListed}
          startIcon={isListed ? <CheckRounded /> : <AddRounded />}
          aria-label={`${t(isListed ? 'inventory.basket.onList' : 'inventory.basket.add')}: ${name}`}
          onClick={() => void outlook.add(item)}
        >
          {t(isListed ? 'inventory.basket.onList' : 'inventory.basket.add')}
        </Button>
      )}
      {canBeEnough && (
        <Button color="inherit" disabled={outlook.isBusy} aria-label={`${t('inventory.forecast.enough')}: ${name}`} onClick={() => void outlook.enough(item)}>
          {t('inventory.forecast.enough')}
        </Button>
      )}
      <Menu anchorEl={menu} open={menu !== null} onClose={() => setMenu(null)}>
        <MenuItem
          disabled={outlook.isBusy}
          onClick={() => {
            setMenu(null);
            void outlook.switchOff(item);
          }}
        >
          {t('inventory.forecast.off')}
        </MenuItem>
      </Menu>
    </ForecastEntry>
  );
}

interface ForecastEntryProps {
  /** Its page in the stock; null for what is in no stock. */
  readonly itemId: number | null;
  readonly text: ReactNode;
  readonly aside?: ReactNode;
  readonly divider: boolean;
  /** The buttons below. */
  readonly children: ReactNode;
}

export function ForecastEntry({ itemId, text, aside, divider, children }: ForecastEntryProps) {
  return (
    <ListItem disablePadding divider={divider} sx={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>
        {itemId === null ? (
          <Box sx={{ flexGrow: 1, minWidth: 0, px: 2, pt: 1 }}>{text}</Box>
        ) : (
          <ListItemButton component="a" href={stockItemHash(itemId)} sx={{ minWidth: 0, pb: 0 }}>
            {text}
          </ListItemButton>
        )}
        {aside}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', px: 1, pb: 0.5 }}>{children}</Box>
    </ListItem>
  );
}
