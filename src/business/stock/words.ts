// What is written the same way in every language here.
import type { Texts } from '../../i18n/messages';

/** "Cost: 2.00 EUR". */
export const labelled = (name: string, value: string): string => `${name}: ${value}`;

/** "Low (3)". */
export const counted = (name: string, count: number, { formatNumber }: Texts): string => `${name} (${formatNumber(count)})`;
