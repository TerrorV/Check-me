import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import PersonAddRounded from '@mui/icons-material/PersonAddRounded';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { AccountSession } from './AccountSession';
import type { AccountResult, Household, Invitation, Me, Member, NewInvitation, Party, Role } from './api';
import { describeAccountFailure } from './failures';
import { InviteDialog } from './InviteDialog';
import { LeaveHouseholdDialog } from './LeaveHouseholdDialog';

interface HouseholdScreenProps {
  readonly account: AccountSession;
  readonly me: Me;
  readonly household: Household;
  /** The user has left the household. */
  readonly onLeft: () => void;
}

type HouseholdDialog =
  | { readonly kind: 'invite'; readonly invitation: NewInvitation }
  | { readonly kind: 'remove'; readonly member: Member }
  | { readonly kind: 'stepDown' | 'leave' };

const isOwnerIn = (party: Party, accountId: string): boolean =>
  party.members.some((member) => member.accountId === accountId && member.role === 'owner');

/** Members with their roles, and for owners the invitations. Nothing of it is kept on the device: it needs a connection. */
export function HouseholdScreen({ account, me, household, onLeft }: HouseholdScreenProps) {
  const texts = useTexts();
  const { t, formatDateTime } = texts;
  const [party, setParty] = useState<Party | null>(null);
  const [invitations, setInvitations] = useState<readonly Invitation[]>([]);
  /** Why the household could not be read; the last answer stays on screen. */
  const [unread, setUnread] = useState<string | null>(null);
  /** Why the last thing the user did had no effect. */
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ readonly at: HTMLElement; readonly member: Member; readonly isOpen: boolean } | null>(null);
  const [dialog, setDialog] = useState<HouseholdDialog | null>(null);
  const { id } = household;

  const read = useCallback(async () => {
    const answer = await account.loadHousehold(id);
    const isOwner = answer.ok && isOwnerIn(answer.value, me.id);
    return { answer, open: isOwner ? await account.invitations(id) : null };
  }, [account, id, me.id]);
  const show = useCallback(
    ({ answer, open }: Awaited<ReturnType<typeof read>>): void => {
      if (!answer.ok) {
        setUnread(describeAccountFailure(answer, texts));
        return;
      }
      setParty(answer.value);
      setInvitations(open?.ok ? open.value : []);
      setUnread(open === null || open.ok ? null : describeAccountFailure(open, texts));
    },
    [texts],
  );
  const load = useCallback(async () => show(await read()), [read, show]);

  useEffect(() => {
    void read().then(show);
    // Someone may have joined or left meanwhile.
    const onReturn = (): void => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [read, show, load]);

  /** Does it, then reads the household again, whatever came of it. Resolves with whether it is done. */
  const act = async (action: () => Promise<AccountResult<unknown>>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    const result = await action();
    await load();
    setBusy(false);
    // The member or the invitation was gone already: the list shows that now.
    const isDone = result.ok || result.code === 'not_found';
    setProblem(isDone ? null : describeAccountFailure(result, texts));
    return isDone;
  };
  const close = (): void => {
    setDialog(null);
    setProblem(null);
  };
  const setRole = (member: Member, role: Role): Promise<boolean> => act(() => account.setRole(id, member.accountId, role));
  const invite = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const result = await account.invite(id);
    setBusy(false);
    if (result.ok) {
      setDialog({ kind: 'invite', invitation: result.value });
    } else {
      setProblem(describeAccountFailure(result, texts));
    }
    await load();
  };

  if (party === null) {
    return unread === null ? (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('household.opening')} />
      </Box>
    ) : (
      <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
        <Alert severity="warning">{unread}</Alert>
        <Button onClick={() => void load()}>{t('common.tryAgain')}</Button>
      </Stack>
    );
  }

  const isOwner = isOwnerIn(party, me.id);
  const nameOf = (member: Member): string =>
    member.accountId === me.id ? t('household.you', { name: member.displayName }) : member.displayName;
  const chosen = menu?.member;
  // Its member stays while the menu fades out.
  const closeMenu = (): void => setMenu(menu && { ...menu, isOpen: false });
  const pick = (next: () => void): void => {
    closeMenu();
    next();
  };
  const confirmed = async (action: () => Promise<boolean>): Promise<void> => {
    if (await action()) {
      close();
    }
  };

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {unread !== null && <Alert severity="warning">{unread}</Alert>}
      {problem !== null && dialog === null && (
        <Alert severity="error" onClose={() => setProblem(null)}>
          {problem}
        </Alert>
      )}
      <section aria-labelledby="household-members">
        <Typography id="household-members" variant="subtitle1" component="h2">
          {t('household.members')}
        </Typography>
        <List disablePadding>
          {party.members.map((member) => (
            <ListItem
              key={member.accountId}
              disableGutters
              secondaryAction={
                isOwner && (
                  <IconButton
                    edge="end"
                    aria-label={t('household.options', { name: member.displayName })}
                    aria-haspopup="menu"
                    disabled={busy}
                    onClick={(e) => setMenu({ at: e.currentTarget, member, isOpen: true })}
                  >
                    <MoreVertRounded />
                  </IconButton>
                )
              }
            >
              <ListItemText
                primary={nameOf(member)}
                secondary={t(member.role === 'owner' ? 'household.owner' : 'household.member')}
                sx={{ overflowWrap: 'anywhere' }}
              />
            </ListItem>
          ))}
        </List>
        <Typography variant="body2" color="text.secondary">
          {t('household.roles')}
        </Typography>
      </section>
      {isOwner && (
        <Button variant="contained" startIcon={<PersonAddRounded />} disabled={busy} onClick={() => void invite()} sx={{ alignSelf: 'flex-start' }}>
          {t('household.invite')}
        </Button>
      )}
      {isOwner && invitations.length > 0 && (
        <section aria-labelledby="household-invitations">
          <Typography id="household-invitations" variant="subtitle1" component="h2">
            {t('household.invitations')}
          </Typography>
          <List disablePadding>
            {invitations.map((invitation) => {
              const date = formatDateTime(new Date(invitation.expiresAt));
              return (
                <ListItem key={invitation.id} disableGutters sx={{ gap: 1 }}>
                  <ListItemText
                    primary={t('household.invitation.until', { date })}
                    secondary={t('household.invitation.uses', { count: invitation.usesLeft })}
                  />
                  <Button
                    disabled={busy}
                    aria-label={t('household.withdraw.until', { date })}
                    onClick={() => void act(() => account.withdraw(id, invitation.id))}
                  >
                    {t('household.withdraw')}
                  </Button>
                </ListItem>
              );
            })}
          </List>
        </section>
      )}
      <Button color="error" disabled={busy} onClick={() => setDialog({ kind: 'leave' })} sx={{ alignSelf: 'flex-start', ml: -1 }}>
        {t('household.leave')}
      </Button>

      <Menu anchorEl={menu?.at} open={menu?.isOpen ?? false} onClose={closeMenu}>
        {chosen?.role === 'member' && (
          <MenuItem onClick={() => pick(() => void setRole(chosen, 'owner'))}>{t('household.makeOwner')}</MenuItem>
        )}
        {chosen?.role === 'owner' && chosen.accountId === me.id && (
          <MenuItem onClick={() => pick(() => setDialog({ kind: 'stepDown' }))}>{t('household.stepDown')}</MenuItem>
        )}
        {chosen?.role === 'owner' && chosen.accountId !== me.id && (
          <MenuItem onClick={() => pick(() => void setRole(chosen, 'member'))}>{t('household.makeMember')}</MenuItem>
        )}
        {chosen !== undefined && chosen.accountId !== me.id && (
          <MenuItem onClick={() => pick(() => setDialog({ kind: 'remove', member: chosen }))}>{t('household.remove')}</MenuItem>
        )}
      </Menu>

      {dialog?.kind === 'invite' && <InviteDialog householdName={party.name} invitation={dialog.invitation} onClose={close} />}
      {dialog?.kind === 'remove' && (
        <ConfirmDialog
          title={t('household.remove.title', { name: dialog.member.displayName })}
          lines={[t('household.remove.text', { name: dialog.member.displayName }), t('household.remove.invitations')]}
          confirmLabel={t('household.remove')}
          problem={problem}
          disabled={busy}
          onConfirm={() => void confirmed(() => act(() => account.removeMember(id, dialog.member.accountId)))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'stepDown' && (
        <ConfirmDialog
          title={t('household.stepDown.title')}
          lines={[t('household.stepDown.text')]}
          confirmLabel={t('household.stepDown')}
          problem={problem}
          disabled={busy}
          onConfirm={() => void confirmed(() => act(() => account.setRole(id, me.id, 'member')))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'leave' && <LeaveHouseholdDialog account={account} me={me} party={party} onChanged={load} onLeft={onLeft} onClose={close} />}
    </Stack>
  );
}
