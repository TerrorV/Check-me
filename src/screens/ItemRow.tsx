import type { ReactNode } from 'react';
import IconButton from '@mui/material/IconButton';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import CheckBoxOutlineBlankRounded from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckBoxRounded from '@mui/icons-material/CheckBoxRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import { useTexts } from '../i18n/context';
import type { Item } from '../store/types';
import { formatAmount } from './amount';

interface ItemRowProps {
  readonly item: Item;
  readonly onToggle: (item: Item) => void;
  readonly onEdit: (item: Item) => void;
  /** One more icon button, before the edit button. */
  readonly action?: ReactNode;
}

/** One item: a tap ticks it off or puts it back. */
export function ItemRow({ item, onToggle, onEdit, action }: ItemRowProps) {
  const texts = useTexts();
  const done = item.state === 'done';
  const amount = formatAmount(item, texts);
  return (
    <ListItem
      disablePadding
      secondaryAction={
        <>
          {action}
          <IconButton edge="end" aria-label={texts.t('list.edit', { name: item.name })} onClick={() => onEdit(item)}>
            <EditRounded />
          </IconButton>
        </>
      }
      // MUI keeps room for one icon button there.
      sx={action === undefined ? undefined : { '& > .MuiListItemButton-root': { pr: 11 } }}
    >
      <ListItemButton role="checkbox" aria-checked={done} onClick={() => onToggle(item)}>
        <ListItemIcon>{done ? <CheckBoxRounded /> : <CheckBoxOutlineBlankRounded />}</ListItemIcon>
        <ListItemText
          primary={
            amount === null ? (
              item.name
            ) : (
              <>
                {item.name}{' '}
                <Typography component="span" variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                  {amount}
                </Typography>
              </>
            )
          }
          sx={{ overflowWrap: 'anywhere' }}
          slotProps={{
            primary: done ? { sx: { textDecoration: 'line-through', color: 'text.secondary' } } : undefined,
          }}
        />
      </ListItemButton>
    </ListItem>
  );
}
