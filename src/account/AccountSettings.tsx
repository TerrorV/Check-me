import { useState } from 'react';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddHomeRounded from '@mui/icons-material/AddHomeRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import DeleteForeverRounded from '@mui/icons-material/DeleteForeverRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { useTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { newId } from '../store/newId';
import type { AccountSession } from './AccountSession';
import { maxAccountNameLength, type AccountFailure, type Me } from './api';
import { DeleteAccountDialog } from './DeleteAccountDialog';
import { describeAccountFailure } from './failures';
import { documentsHash } from './route';
import { SignOutDialog } from './SignOutDialog';
import { useAccount } from './useAccount';

type AccountDialog = 'rename' | 'household' | 'signOut' | 'delete';

const plain = { textTransform: 'none' } as const;

/** On the household's page: the households of whoever is signed in, and their account. `SessionNotice` asks to sign in again. */
export function AccountSettings({ account, me }: { readonly account: AccountSession; readonly me: Me }) {
  const texts = useTexts();
  const { t } = texts;
  const { status, household } = useAccount(account);
  const [dialog, setDialog] = useState<AccountDialog | null>(null);
  /** The household being made: the same ID for every try of one dialog. */
  const [householdId, setHouseholdId] = useState('');

  const close = (): void => setDialog(null);
  const worded = (failure: AccountFailure | null): string | null => (failure === null ? null : describeAccountFailure(failure, texts));
  const isSignedIn = status === 'signedIn';
  const hasChoice = me.parties.length > 1;

  return (
    <>
      {(isSignedIn || hasChoice) && (
        <section aria-labelledby="account-households">
          <Typography id="account-households" variant="subtitle1" component="h2">
            {t('account.households')}
          </Typography>
          {hasChoice && (
            <List aria-labelledby="account-households" disablePadding>
              {me.parties.map((party) => {
                const isChosen = party.id === household?.id;
                return (
                  <ListItem key={party.id} disablePadding>
                    <ListItemButton
                      component="button"
                      aria-current={isChosen}
                      selected={isChosen}
                      onClick={() => {
                        if (!isChosen) {
                          account.chooseHousehold(party.id);
                          window.location.hash = documentsHash; // the open list is another household's
                        }
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: 40 }}>{isChosen && <CheckRounded />}</ListItemIcon>
                      <ListItemText primary={party.name} sx={{ overflowWrap: 'anywhere' }} />
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          )}
          {isSignedIn && (
            <Button
              variant={household === null ? 'contained' : 'text'}
              startIcon={<AddHomeRounded />}
              onClick={() => {
                setHouseholdId(newId());
                setDialog('household');
              }}
              sx={plain}
            >
              {t('account.newHousehold')}
            </Button>
          )}
        </section>
      )}
      <section aria-labelledby="account-own">
        <Typography id="account-own" variant="subtitle1" component="h2">
          {t('account.open')}
        </Typography>
        <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {t('account.signedInAs', { name: me.displayName })}
        </Typography>
        <Stack sx={{ alignItems: 'flex-start' }}>
          {isSignedIn && (
            <Button startIcon={<EditRounded />} onClick={() => setDialog('rename')} sx={plain}>
              {t('account.rename')}
            </Button>
          )}
          <Button startIcon={<LogoutRounded />} onClick={() => setDialog('signOut')} sx={plain}>
            {t('account.signOut')}
          </Button>
          {isSignedIn && (
            <Button color="error" startIcon={<DeleteForeverRounded />} onClick={() => setDialog('delete')} sx={plain}>
              {t('account.delete')}
            </Button>
          )}
        </Stack>
      </section>
      {dialog === 'rename' && (
        <NameDialog
          title={t('account.rename')}
          submitLabel={t('edit.save')}
          initialName={me.displayName}
          maxLength={maxAccountNameLength}
          onSubmit={async (name) => worded(await account.rename(name))}
          onClose={close}
        />
      )}
      {dialog === 'household' && (
        <NameDialog
          title={t('account.newHousehold')}
          submitLabel={t('account.newHousehold.create')}
          maxLength={maxAccountNameLength}
          onSubmit={async (name) => worded(await account.createHousehold(householdId, name))}
          onClose={close}
        />
      )}
      {dialog === 'signOut' && <SignOutDialog account={account} onClose={close} />}
      {dialog === 'delete' && <DeleteAccountDialog account={account} onClose={close} />}
    </>
  );
}
