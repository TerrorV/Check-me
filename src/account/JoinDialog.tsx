import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useSharedTexts } from '../i18n/context';
import type { AccountFailure, InvitationPreview, Me, Party, PartyKind } from './api';
import { describePartyFailure } from './partyFailures';
import type { JoinSession } from './people';
import { ProviderButtons } from './ProviderButtons';
import { useAccount } from './useAccount';

interface PartProps {
  readonly account: JoinSession;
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
  const { t } = useSharedTexts();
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
function SignInFirst({ account, kind }: PartProps & { readonly kind: PartyKind }) {
  const { t } = useSharedTexts();
  const { signInProblem } = useAccount(account);
  return (
    <Body
      lines={[t(kind === 'business' ? 'join.signIn.business' : 'join.signIn')]}
      problem={signInProblem === null ? null : t(signInProblem === 'cancelled' ? 'account.signIn.cancelled' : 'account.signIn.failed')}
      closeLabel={t('join.notNow')}
      onClose={() => account.dismissInvitation()}
    >
      <ProviderButtons account={account} />
    </Body>
  );
}

interface DecideProps extends PartProps {
  readonly me: Me;
  readonly preview: InvitationPreview | null;
  readonly onPreview: (preview: InvitationPreview) => void;
  readonly onJoined: (party: Party) => void;
}

/** Names the household or the business and who invites, and joins only when told to. */
function Decide({ account, me, preview, onPreview, onJoined }: DecideProps) {
  const texts = useSharedTexts();
  const { t } = texts;
  const [failure, setFailure] = useState<AccountFailure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    void account.lookAtInvitation().then((result) => {
      if (stopped) {
        return;
      }
      if (result.ok) {
        onPreview(result.value);
      } else {
        setFailure(result);
      }
    });
    return () => {
      stopped = true;
    };
  }, [account, onPreview]);

  const lookAgain = async (): Promise<void> => {
    setFailure(null);
    const result = await account.lookAtInvitation();
    if (result.ok) {
      onPreview(result.value);
    } else {
      setFailure(result);
    }
  };
  const join = async (): Promise<void> => {
    setBusy(true);
    setFailure(null);
    const result = await account.acceptInvitation();
    setBusy(false);
    if (result.ok) {
      onJoined(result.value);
    } else {
      setFailure(result);
    }
  };

  const isInvalid = failure?.code === 'invitation_invalid';
  const lines = isInvalid
    ? []
    : preview !== null
      ? [
          t(preview.partyKind === 'business' ? 'join.text.business' : 'join.text', { invitedBy: preview.invitedBy, name: preview.partyName }),
          t(preview.role === 'staff' ? 'join.effect.staff' : 'join.effect', { name: me.displayName }),
        ]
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
      problem={failure === null ? null : describePartyFailure(failure, texts)}
      closeLabel={t(isInvalid ? 'common.close' : 'join.notNow')}
      onClose={() => account.dismissInvitation()}
      action={action}
    />
  );
}

interface JoinDialogProps extends PartProps {
  /** What this app is for: an invitation is taken for one to that until the server says what it is to. */
  readonly kind: PartyKind;
  /** The user has joined; the session shows it already, if it belongs in this app. */
  readonly onJoined: (party: Party) => void;
}

/** Over every screen while an invitation (`#/join/{token}`) was opened and not answered. */
export function JoinDialog({ account, kind, onJoined }: JoinDialogProps) {
  const { t } = useSharedTexts();
  const { invitation, status, providers, me } = useAccount(account);
  const titleId = useId();
  /** What the server said, and for whom and what. */
  const [known, setKnown] = useState<{ readonly key: string; readonly preview: InvitationPreview } | null>(null);
  const key = `${me?.id ?? ''} ${invitation ?? ''}`;
  const onPreview = useCallback((preview: InvitationPreview) => setKnown({ key, preview }), [key]);
  if (invitation === null) {
    return null;
  }
  const preview = known?.key === key ? known.preview : null;
  const shownKind = preview?.partyKind ?? (preview === null ? kind : 'household');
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
      <DialogTitle id={titleId}>{t(shownKind === 'business' ? 'join.title.business' : 'join.title')}</DialogTitle>
      {nobodyCanSignIn ? (
        <Body lines={[t('join.notHere')]} closeLabel={t('common.close')} onClose={() => account.dismissInvitation()} />
      ) : status === 'unknown' ? (
        <Waiting account={account} />
      ) : status === 'signedIn' && me !== null ? (
        <Decide key={key} account={account} me={me} preview={preview} onPreview={onPreview} onJoined={onJoined} />
      ) : (
        <SignInFirst account={account} kind={kind} />
      )}
    </Dialog>
  );
}
