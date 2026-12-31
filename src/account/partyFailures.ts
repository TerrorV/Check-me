import type { SharedTexts } from '../i18n/context';
import type { AccountFailure } from './api';

const minute = 60_000;

/** When to try again, in whole minutes or hours, never too early. */
function describeWait(ms: number, { t }: SharedTexts): string {
  const minutes = Math.max(1, Math.ceil(ms / minute));
  return minutes < 60 ? t('account.again.minutes', { count: minutes }) : t('account.again.hours', { count: Math.ceil(minutes / 60) });
}

/** Why a call about people, households and businesses did not work, in the user's words. For both apps. */
export function describePartyFailure(failure: AccountFailure, texts: SharedTexts): string {
  const { t } = texts;
  const { retryAfterMs: wait } = failure;
  switch (failure.code) {
    case 'invitation_invalid':
      return t('join.invalid');
    case 'last_owner':
      return t('account.problem.lastOwner');
    case 'owner_only':
      return t('account.problem.ownerOnly');
    case 'owner_or_member_only':
      return t('account.problem.notStaff');
    case 'too_many_parties':
      return t('account.problem.tooManyParties');
    case 'too_many_new_parties':
      return `${t('account.problem.tooManyNew')} ${wait === undefined ? t('account.again.tomorrow') : describeWait(wait, texts)}`;
    case 'too_many_documents':
      return t('account.problem.tooManyDocuments');
  }
  switch (failure.status) {
    case 0:
      return t('account.problem.offline');
    case 401:
      return t('account.problem.signedOut');
    case 429:
      return wait === undefined || wait <= minute ? t('account.problem.limited') : `${t('account.problem.tooManyTries')} ${describeWait(wait, texts)}`;
    default:
      return t('account.problem.other');
  }
}
