import type { Texts } from '../i18n/messages';
import type { AccountFailure } from './api';

/** Why a call about the account did not work, in the user's words. */
export function describeAccountFailure(failure: AccountFailure, { t }: Texts): string {
  switch (failure.code) {
    case 'invitation_invalid':
      return t('join.invalid');
    case 'last_owner':
      return t('household.problem.lastOwner');
    case 'owner_only':
      return t('household.problem.ownerOnly');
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
