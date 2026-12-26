import { useEffect, useState } from 'react';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { AccountSession, DeletionPreview } from './AccountSession';
import { describeAccountFailure } from './failures';
import { useUnsent } from './useUnsent';

interface DeleteAccountDialogProps {
  readonly account: AccountSession;
  readonly onClose: () => void;
}

/** Says which households go with the account and which ones go on without it, before anything is deleted. */
export function DeleteAccountDialog({ account, onClose }: DeleteAccountDialogProps) {
  const texts = useTexts();
  const { t, formatList } = texts;
  const [unsent, recount] = useUnsent(account);
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    void account.previewDeletion().then((result) => {
      if (stopped) {
        return;
      }
      if (result.ok) {
        setPreview(result.value);
      } else {
        setProblem(describeAccountFailure(result, texts));
      }
    });
    return () => {
      stopped = true;
    };
  }, [account, texts]);

  const deleteAccount = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    if ((await recount()) <= (unsent ?? 0)) {
      const failure = await account.deleteAccount();
      if (failure?.code === 'last_owner') {
        // Someone joined or stepped down since the dialog opened.
        setProblem(t('account.delete.lastOwner'));
      } else {
        setProblem(failure === null ? null : describeAccountFailure(failure, texts));
      }
    }
    setBusy(false);
  };

  const { deleted = [], left = [], blocked = [] } = preview ?? {};
  const isBlocked = blocked.length > 0;
  const lines = isBlocked
    ? [t('account.delete.blocked', { names: formatList(blocked) })]
    : [
        t('account.delete.text'),
        ...(preview === null && problem === null ? [t('account.delete.checking')] : []),
        ...(deleted.length > 0 ? [t('account.delete.goes', { names: formatList(deleted) })] : []),
        ...(left.length > 0 ? [t('account.delete.stays', { names: formatList(left) })] : []),
        ...(unsent !== null && unsent > 0 ? [t('account.unsent', { count: unsent })] : []),
      ];

  return (
    <ConfirmDialog
      title={t('account.delete.title')}
      lines={lines}
      confirmLabel={t('account.delete')}
      problem={problem}
      disabled={busy || unsent === null || preview === null || isBlocked}
      onConfirm={() => void deleteAccount()}
      onClose={onClose}
    />
  );
}
