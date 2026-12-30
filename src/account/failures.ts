import type { Texts } from '../i18n/messages';
import { copyIncomplete, copyUnfinished, documentEnded, type AccountFailure } from './api';
import { describePartyFailure } from './partyFailures';

/** Why a call about the account did not work, in the user's words. */
export function describeAccountFailure(failure: AccountFailure, texts: Texts): string {
  const { t } = texts;
  switch (failure.code) {
    case 'other_party':
      return t('documents.problem.otherHousehold');
    case documentEnded.code:
      return t('documents.problem.ended');
    case copyUnfinished.code:
      return t('copy.problem.unfinished');
    case copyIncomplete.code:
      return t('copy.problem.incomplete');
    default:
      return describePartyFailure(failure, texts);
  }
}
