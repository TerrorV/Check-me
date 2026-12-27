import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { AccountSession, LooseDocument } from './AccountSession';
import { describeItems } from './describeDocument';
import { useAccount } from './useAccount';

interface DeviceListsProps {
  readonly account: AccountSession;
  /** The list on screen; it is not offered. */
  readonly openId: string | undefined;
  /** Why the list on screen cannot be shared; null when that is not the matter. */
  readonly sharingNeeds: 'account' | 'server' | null;
  readonly onOpen: (listId: string) => void;
  readonly onSignIn: () => void;
}

/**
 * For someone who is not signed in, in the open-list dialog: that a list only this device has cannot be shared (PLAN.md
 * D24), and the other lists of that kind. Those have no link that works, so this is the way back to them.
 */
export function DeviceLists({ account, openId, sharingNeeds, onOpen, onSignIn }: DeviceListsProps) {
  const texts = useTexts();
  const { t } = texts;
  const { status, providers } = useAccount(account);
  const [lists, setLists] = useState<readonly LooseDocument[]>([]);
  useEffect(() => {
    let stopped = false;
    void account.deviceLists().then((found) => {
      if (!stopped) {
        setLists(found);
      }
    });
    return () => {
      stopped = true;
    };
  }, [account]);
  const others = lists.filter(({ id }) => id !== openId);

  return (
    <>
      {sharingNeeds !== null && (
        <Alert
          severity="info"
          sx={{ mb: 2, flexWrap: 'wrap' }}
          action={
            status === 'signedOut' &&
            (providers ?? []).length > 0 && (
              <Button color="inherit" size="small" onClick={onSignIn}>
                {t('account.signIn')}
              </Button>
            )
          }
        >
          {t(sharingNeeds === 'account' ? 'openList.needsAccount' : 'openList.needsServer')}
        </Alert>
      )}
      {others.length > 0 && (
        <section aria-labelledby="device-lists">
          <Typography id="device-lists" variant="subtitle2" component="h3">
            {t('openList.others')}
          </Typography>
          <List aria-labelledby="device-lists" disablePadding sx={{ mb: 1 }}>
            {others.map(({ id, items }) => (
              <ListItem key={id} disablePadding>
                <ListItemButton onClick={() => onOpen(id)}>
                  <ListItemText primary={describeItems(items, texts)} sx={{ overflowWrap: 'anywhere' }} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </section>
      )}
    </>
  );
}
