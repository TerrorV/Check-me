import { useState } from 'react';
import { useSharedTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { AccountFailure } from './api';
import { describePartyFailure } from './partyFailures';
import type { CountsUnsent } from './people';
import { useUnsent } from './useUnsent';

interface SignOutDialogProps {
  readonly account: CountsUnsent & { signOut(): Promise<AccountFailure | null> };
  /** What goes from this device. */
  readonly text: string;
  readonly onClose: () => void;
}

/** Says what signing out removes from this device, and what would be lost with it. */
export function SignOutDialog({ account, text, onClose }: SignOutDialogProps) {
  const texts = useSharedTexts();
  const { t } = texts;
  const [unsent, recount] = useUnsent(account);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const signOut = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    // More than the dialog said, such as from another tab: said first.
    if ((await recount()) <= (unsent ?? 0)) {
      const failure = await account.signOut();
      setProblem(failure === null ? null : describePartyFailure(failure, texts));
    }
    setBusy(false);
  };

  return (
    <ConfirmDialog
      title={t('account.signOut.title')}
      lines={[text, ...(unsent !== null && unsent > 0 ? [t('account.unsent', { count: unsent })] : [])]}
      confirmLabel={t('account.signOut')}
      problem={problem}
      disabled={busy || unsent === null}
      onConfirm={() => void signOut()}
      onClose={onClose}
    />
  );
}
