import { useCallback } from 'react';
import { useSharedTexts } from '../i18n/context';
import type { texts as english } from '../i18n/household/en';
import { createLazyTexts } from '../i18n/lazyTexts';
import type { AccountFailure } from './api';
import { describePartyFailure } from './partyFailures';

const household = createLazyTexts<typeof english>({
  en: () => import('../i18n/household/en'),
  bg: () => import('../i18n/household/bg'),
  es: () => import('../i18n/household/es'),
});

export const loadHouseholdTexts = household.load;

/** `t` for the page of a household or a business. Needs a Suspense around it: they may still be loading. */
export const useHouseholdTexts = household.useTranslate;

/** Why something about these people did not work, in the user's words. */
export function useDescribeFailure(isBusiness: boolean): (failure: AccountFailure) => string {
  const texts = useSharedTexts();
  const t = useHouseholdTexts();
  return useCallback(
    (failure) => {
      if (failure.code === 'last_owner' && isBusiness) {
        return t('household.lastOwner.business');
      }
      // Here it is about someone who was to become an owner, not about whoever is signed in.
      return failure.code === 'too_many_parties' ? t('household.tooManyOwned') : describePartyFailure(failure, texts);
    },
    [isBusiness, t, texts],
  );
}
