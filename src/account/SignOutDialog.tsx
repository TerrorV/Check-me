import { useState } from 'react';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { AccountSession } from './AccountSession';
import { describeAccountFailure } from './failures';
import { useUnsent } from './useUnsent';

interface SignOutDialogProps {
  readonly account: AccountSession;
  readonly onClose: () => void;
}

/** Says what signing out removes from this device, and what would be lost with it. */
export function SignOutDialog({ account, onClose }: SignOutDialogProps) {
  const texts = useTexts();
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
      setProblem(failure === null ? null : describeAccountFailure(failure, texts));
    }
    setBusy(false);
  };

  return (
    <ConfirmDialog
      title={t('account.signOut.title')}
      lines={[t('account.signOut.text'), ...(unsent !== null && unsent > 0 ? [t('account.unsent', { count: unsent })] : [])]}
      confirmLabel={t('account.signOut')}
      problem={problem}
      disabled={busy || unsent === null}
      onConfirm={() => void signOut()}
      onClose={onClose}
    />
  );
}
