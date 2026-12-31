// Whether photos of a household can be read, how many are left and why not, in words (PLAN.md D25).
import type { Texts } from '../i18n/messages';
import { recognitionModes, type Capabilities, type RecognitionAllowance, type RecognitionSettings, type RecognitionUsage } from '../inventory/client';
import { canReadPhotos, hasItsKey } from './ownKey';

/** How many of the included photos are left; null when nothing counts them. */
export function describeLeft({ allowance }: Capabilities, { t }: Texts): string | null {
  const limit = allowance?.limit ?? null;
  return limit === null ? null : t('recognition.included.left', { count: limit.left, photos: limit.photos });
}

/** The household has no free photos: they are for a person, and its owner has them in another household (accounts-v1.md). */
export const hasThemElsewhere = (allowance: RecognitionAllowance | null): boolean => allowance?.plan.toLowerCase() === 'none';

export function describeElsewhere(isOwner: boolean, { t }: Texts): string {
  return t(isOwner ? 'recognition.included.elsewhere' : 'recognition.included.elsewhere.member');
}

/** Why no included photo can be read now, and what helps. A photo that was refused knows better than an allowance read before. */
export function describeNoneLeft(allowance: RecognitionAllowance, isOwner: boolean, texts: Texts, isUsedUp = allowance.limit?.left === 0): string[] {
  const { t } = texts;
  const isElsewhere = hasThemElsewhere(allowance);
  return [
    isElsewhere ? describeElsewhere(isOwner, texts) : t(isUsedUp ? 'recognition.included.usedUp' : 'recognition.included.unavailable'),
    ...(isElsewhere || (isUsedUp && allowance.plan.toLowerCase() === 'free') ? [t('recognition.included.paid')] : []),
    t(isOwner ? 'recognition.included.ownKey' : 'recognition.included.askOwner'),
  ];
}

export function isLimitReached({ monthlyPhotoLimit, monthlyCostLimit }: RecognitionSettings, { photos, estimatedCost }: RecognitionUsage): boolean {
  return (monthlyPhotoLimit !== null && photos >= monthlyPhotoLimit) || (monthlyCostLimit !== null && estimatedCost >= monthlyCostLimit);
}

/** What keeps a household's own key from reading photos; `unknown`: nothing its owner can see or change. */
export type Obstacle = 'noService' | 'noKey' | 'allOff' | 'limit' | 'unknown';

export function findObstacle(settings: RecognitionSettings, usage: RecognitionUsage | null): Obstacle {
  if (settings.engines.length === 0) {
    return 'noService';
  }
  if (!canReadPhotos(settings)) {
    return settings.engines.some(hasItsKey) && recognitionModes.every((mode) => settings.modes[mode] === null) ? 'allOff' : 'noKey';
  }
  return usage !== null && isLimitReached(settings, usage) ? 'limit' : 'unknown';
}
