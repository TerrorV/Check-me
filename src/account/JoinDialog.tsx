import { useEffect, useId, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useTexts } from '../i18n/context';
import type { AccountSession } from './AccountSession';
import type { AccountFailure, InvitationPreview, Me } from './api';
import { describeAccountFailure } from './failures';
import { ProviderButtons } from './ProviderButtons';
import { householdHash } from './route';
import { useAccount } from './useAccount';

interface PartProps {
  readonly account: AccountSession;
}

interface BodyProps {
  readonly lines: readonly string[];
  readonly problem?: string | null;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
  /** The button that goes on, if there is a way to. */
  readonly action?: ReactNode;
}

function Body({ lines, problem = null, closeLabel, onClose, children, action }: BodyProps) {
  return (
    <>
      <DialogContent>
        {lines.map((line) => (
          <DialogContentText key={line} sx={{ mb: 1, overflowWrap: 'anywhere' }}>
            {line}
          </DialogContentText>
        ))}
        {problem !== null && <Alert severity="error">{problem}</Alert>}
        {children}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{closeLabel}</Button>
        {action}
      </DialogActions>
    </>
  );
}

/** Nobody has said yet whether there are accounts here, or who is signed in. */
function Waiting({ account }: PartProps) {
  const { t } = useTexts();
  const [unanswered, setUnanswered] = useState(false);
  useEffect(() => {
    // An answer changes the status, and with it what is shown.
    void account.check().then(() => setUnanswered(true));
  }, [account]);
  const tryAgain = async (): Promise<void> => {
    setUnanswered(false);
    await account.check();
    setUnanswered(true);
  };
  return (
    <Body
      lines={unanswered ? [] : [t('join.checking')]}
      problem={unanswered ? t('account.problem.offline') : null}
      closeLabel={t('join.notNow')}
      onClose={() => account.dismissInvitation()}
      action={unanswered && <Button onClick={() => void tryAgain()}>{t('common.tryAgain')}</Button>}
    />
  );
}

/** Only someone signed in may see what the invitation is for (accounts-v1.md). It waits here while they sign in. */
function SignInFirst({ account }: PartProps) {
  const { t } = useTexts();
  const { signInProblem } = useAccount(account);
  return (
    <Body
      lines={[t('join.signIn')]}
      problem={signInProblem === null ? null : t(signInProblem === 'cancelled' ? 'account.signIn.cancelled' : 'account.signIn.failed')}
      closeLabel={t('join.notNow')}
      onClose={() => account.dismissInvitation()}
    >
      <ProviderButtons account={account} />
    </Body>
  );
}

/** Names the household and who invites, and joins only when told to. */
function Decide({ account, me }: PartProps & { readonly me: Me }) {
  const texts = useTexts();
  const { t } = texts;
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    void account.lookAtInvitation().then((result) => {
      if (stopped) {
        return;
      }
      if (result.ok) {
        setPreview(result.value);
      } else {
        setFailure(result);
      }
    });
    return () => {
      stopped = true;
    };
  }, [account]);

  const lookAgain = async (): Promise<void> => {
    setFailure(null);
    const result = await account.lookAtInvitation();
    if (result.ok) {
      setPreview(result.value);
    } else {
      setFailure(result);
    }
  };
  const join = async (): Promise<void> => {
    setBusy(true);
    setFailure(null);
    const refused = await account.acceptInvitation();
    setBusy(false);
    setFailure(refused);
    if (refused === null) {
      window.location.hash = householdHash;
    }
  };

  const isInvalid = failure?.code === 'invitation_invalid';
  const lines = isInvalid
    ? []
    : preview !== null
      ? [t('join.text', { invitedBy: preview.invitedBy, name: preview.partyName }), t('join.effect', { name: me.displayName })]
      : failure === null
        ? [t('join.checking')]
        : [];
  const action = isInvalid ? null : preview !== null ? (
    <Button variant="contained" disabled={busy} onClick={() => void join()}>
      {t('join.join')}
    </Button>
  ) : (
    failure !== null && <Button onClick={() => void lookAgain()}>{t('common.tryAgain')}</Button>
  );
  return (
    <Body
      lines={lines}
      problem={failure === null ? null : describeAccountFailure(failure, texts)}
      closeLabel={t(isInvalid ? 'common.close' : 'join.notNow')}
      onClose={() => account.dismissInvitation()}
      action={action}
    />
  );
}

/** Over every screen while an invitation (`#/join/{token}`) was opened and not answered. */
export function JoinDialog({ account }: PartProps) {
  const { t } = useTexts();
  const { invitation, status, providers, me } = useAccount(account);
  const titleId = useId();
  if (invitation === null) {
    return null;
  }
  const nobodyCanSignIn = status === 'off' || (status === 'signedOut' && providers?.length === 0);
  return (
    // A tap beside the dialog does not close it: the link is gone from the address by now.
    <Dialog
      open
      onClose={(_, reason) => reason === 'escapeKeyDown' && account.dismissInvitation()}
      fullWidth
      maxWidth="xs"
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>{t('join.title')}</DialogTitle>
      {nobodyCanSignIn ? (
        <Body lines={[t('join.notHere')]} closeLabel={t('common.close')} onClose={() => account.dismissInvitation()} />
      ) : status === 'unknown' ? (
        <Waiting account={account} />
      ) : status === 'signedIn' && me !== null ? (
        <Decide key={`${me.id} ${invitation}`} account={account} me={me} />
      ) : (
        <SignInFirst account={account} />
      )}
    </Dialog>
  );
}
