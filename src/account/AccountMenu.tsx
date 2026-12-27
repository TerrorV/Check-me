import { useState } from 'react';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import AccountCircleRounded from '@mui/icons-material/AccountCircleRounded';
import AddHomeRounded from '@mui/icons-material/AddHomeRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import DeleteForeverRounded from '@mui/icons-material/DeleteForeverRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import ChecklistRounded from '@mui/icons-material/ChecklistRounded';
import GroupRounded from '@mui/icons-material/GroupRounded';
import LoginRounded from '@mui/icons-material/LoginRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { useTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { newId } from '../store/newId';
import type { AccountSession } from './AccountSession';
import { maxAccountNameLength, type AccountFailure } from './api';
import { DeleteAccountDialog } from './DeleteAccountDialog';
import { describeAccountFailure } from './failures';
import { documentsHash, householdHash } from './route';
import { SignInDialog } from './SignInDialog';
import { SignOutDialog } from './SignOutDialog';
import { useAccount } from './useAccount';

type AccountDialog = 'signIn' | 'rename' | 'household' | 'signOut' | 'delete';

/** App bar button: sign in, or the menu of the account. Nothing where the server has no accounts or nobody can sign in. */
export function AccountMenu({ account }: { readonly account: AccountSession }) {
  const texts = useTexts();
  const { t } = texts;
  const { status, providers, me, household } = useAccount(account);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<AccountDialog | null>(null);
  /** The household being made: the same ID for every try of one dialog. */
  const [householdId, setHouseholdId] = useState('');

  const choose = (next: AccountDialog): void => {
    setAnchor(null);
    setHouseholdId(newId());
    setDialog(next);
  };
  const close = (): void => setDialog(null);
  const worded = (failure: AccountFailure | null): string | null => (failure === null ? null : describeAccountFailure(failure, texts));

  if (status === 'off' || status === 'unknown' || (status === 'signedOut' && (providers ?? []).length === 0)) {
    return null;
  }

  return (
    <>
      {status === 'signedOut' || me === null ? (
        <IconButton data-account color="inherit" aria-label={t('account.signIn')} onClick={() => choose('signIn')}>
          <LoginRounded />
        </IconButton>
      ) : (
        <>
          <IconButton
            data-account
            color="inherit"
            aria-label={t('account.open')}
            aria-haspopup="menu"
            aria-expanded={anchor !== null}
            onClick={(e) => setAnchor(e.currentTarget)}
          >
            <AccountCircleRounded />
          </IconButton>
          <Menu
            anchorEl={anchor}
            open={anchor !== null}
            onClose={() => setAnchor(null)}
            slotProps={{ list: { 'aria-label': t('account.open') }, paper: { sx: { maxWidth: 320 } } }}
          >
            <ListSubheader role="presentation" sx={{ lineHeight: 1.5, py: 1, overflowWrap: 'anywhere' }}>
              {t('account.signedInAs', { name: me.displayName })}
            </ListSubheader>
            {me.parties.map((party) => (
              <MenuItem
                key={party.id}
                role="menuitemradio"
                aria-checked={party.id === household?.id}
                selected={party.id === household?.id}
                onClick={() => {
                  setAnchor(null);
                  if (party.id !== household?.id) {
                    account.chooseHousehold(party.id);
                    window.location.hash = documentsHash; // the open list is another household's
                  }
                }}
              >
                <ListItemIcon>{party.id === household?.id && <CheckRounded />}</ListItemIcon>
                <ListItemText primary={party.name} sx={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }} />
              </MenuItem>
            ))}
            {household !== null && (
              <MenuItem
                onClick={() => {
                  setAnchor(null);
                  window.location.hash = documentsHash;
                }}
              >
                <ListItemIcon>
                  <ChecklistRounded />
                </ListItemIcon>
                <ListItemText primary={t('account.documents')} />
              </MenuItem>
            )}
            {status === 'signedIn' && [
              household !== null && (
                <MenuItem key="members" onClick={() => (window.location.hash = householdHash)}>
                  <ListItemIcon>
                    <GroupRounded />
                  </ListItemIcon>
                  <ListItemText primary={t('account.members')} />
                </MenuItem>
              ),
              <MenuItem key="household" onClick={() => choose('household')}>
                <ListItemIcon>
                  <AddHomeRounded />
                </ListItemIcon>
                <ListItemText primary={t('account.newHousehold')} />
              </MenuItem>,
              <Divider key="divider" />,
              <MenuItem key="rename" onClick={() => choose('rename')}>
                <ListItemIcon>
                  <EditRounded />
                </ListItemIcon>
                <ListItemText primary={t('account.rename')} />
              </MenuItem>,
              <MenuItem key="delete" onClick={() => choose('delete')}>
                <ListItemIcon>
                  <DeleteForeverRounded />
                </ListItemIcon>
                <ListItemText primary={t('account.delete')} />
              </MenuItem>,
            ]}
            {status === 'ended' && (
              <MenuItem onClick={() => choose('signIn')}>
                <ListItemIcon>
                  <LoginRounded />
                </ListItemIcon>
                <ListItemText primary={t('account.signInAgain')} />
              </MenuItem>
            )}
            <MenuItem onClick={() => choose('signOut')}>
              <ListItemIcon>
                <LogoutRounded />
              </ListItemIcon>
              <ListItemText primary={t('account.signOut')} />
            </MenuItem>
          </Menu>
        </>
      )}
      {dialog === 'signIn' && <SignInDialog account={account} onClose={close} />}
      {dialog === 'rename' && me !== null && (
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
