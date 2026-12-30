import { useState } from 'react';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import AddBusinessRounded from '@mui/icons-material/AddBusinessRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { businessesOf, type Household, type Me } from '../account/api';
import type { BusinessSession } from './BusinessSession';
import { NewBusinessDialog } from './NewBusinessDialog';
import { useBusinessTexts } from './texts';

interface BusinessMenuProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
}

/** Which business is on screen, the others, and a new one. */
export function BusinessMenu({ session, me, business }: BusinessMenuProps) {
  const { t } = useBusinessTexts();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Button
        color="inherit"
        aria-label={t('business.switch', { name: business.name })}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        endIcon={<ExpandMoreRounded />}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ textTransform: 'none', minWidth: 0, maxWidth: { xs: '60%', sm: '50%' }, lineHeight: 1.2, textAlign: 'end', overflowWrap: 'anywhere' }}
      >
        {business.name}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        {businessesOf(me).map(({ id, name }) => (
          <MenuItem
            key={id}
            role="menuitemradio"
            aria-checked={id === business.id}
            selected={id === business.id}
            onClick={() => {
              setAnchor(null);
              session.chooseBusiness(id);
            }}
          >
            <ListItemIcon>{id === business.id && <CheckRounded />}</ListItemIcon>
            <ListItemText primary={name} slotProps={{ primary: { sx: { whiteSpace: 'normal', overflowWrap: 'anywhere' } } }} />
          </MenuItem>
        ))}
        <Divider component="li" />
        <MenuItem
          onClick={() => {
            setAnchor(null);
            setCreating(true);
          }}
        >
          <ListItemIcon>
            <AddBusinessRounded />
          </ListItemIcon>
          <ListItemText primary={t('business.new')} />
        </MenuItem>
      </Menu>
      {creating && <NewBusinessDialog session={session} onClose={() => setCreating(false)} />}
    </>
  );
}
