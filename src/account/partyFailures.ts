import type { SharedTexts } from '../i18n/context';
import type { AccountFailure } from './api';

/** Why a call about people, households and businesses did not work, in the user's words. For both apps. */
export function describePartyFailure(failure: AccountFailure, { t }: SharedTexts): string {
  switch (failure.code) {
    case 'invitation_invalid':
      return t('join.invalid');
    case 'last_owner':
      return t('account.problem.lastOwner');
    case 'owner_only':
      return t('account.problem.ownerOnly');
    case 'owner_or_member_only':
      return t('account.problem.notStaff');
  }
  switch (failure.status) {
    case 0:
      return t('account.problem.offline');
    case 401:
      return t('account.problem.signedOut');
    case 429:
      return t('account.problem.limited');
    default:
      return t('account.problem.other');
  }
}
