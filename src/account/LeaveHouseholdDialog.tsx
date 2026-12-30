import { useState } from 'react';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import type { Me, Party } from './api';
import { useDescribeFailure, useHouseholdTexts } from './householdTexts';
import type { PeopleSession } from './people';
import { useUnsent } from './useUnsent';

interface LeaveHouseholdDialogProps {
  readonly account: PeopleSession;
  readonly me: Me;
  readonly party: Party;
  /** The server refused: the members may not be the ones on screen any more. */
  readonly onChanged: () => Promise<void>;
  readonly onLeft: () => void;
  readonly onClose: () => void;
}

/** Says what is lost by leaving, or why the user cannot leave. */
export function LeaveHouseholdDialog({ account, me, party, onChanged, onLeft, onClose }: LeaveHouseholdDialogProps) {
  const t = useHouseholdTexts();
  const isBusiness = party.kind === 'business';
  const describe = useDescribeFailure(isBusiness);
  const [unsent, recount] = useUnsent(account);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const others = party.members.filter((member) => member.accountId !== me.id);
  const isOwner = party.members.some((member) => member.accountId === me.id && member.role === 'owner');
  const isLastOwner = isOwner && !others.some((member) => member.role === 'owner');

  const leave = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    if ((await recount()) <= (unsent ?? 0)) {
      const failure = await account.leaveHousehold(party.id);
      if (failure === null) {
        onLeft();
        return;
      }
      await onChanged();
      setProblem(describe(failure));
    }
    setBusy(false);
  };

  const lines = isLastOwner
    ? [t(others.length === 0 ? 'household.leave.alone' : 'household.leave.lastOwner')]
    : [
        t(isBusiness ? 'household.leave.text.business' : 'household.leave.text'),
        ...(unsent !== null && unsent > 0 ? [t(isBusiness ? 'household.leave.unsent.business' : 'household.leave.unsent', { count: unsent })] : []),
      ];
  return (
    <ConfirmDialog
      title={t('household.leave.title', { name: party.name })}
      lines={lines}
      confirmLabel={t(isBusiness ? 'household.leave.business' : 'household.leave')}
      problem={isLastOwner ? null : problem}
      disabled={busy || unsent === null || isLastOwner}
      onConfirm={() => void leave()}
      onClose={onClose}
    />
  );
}
