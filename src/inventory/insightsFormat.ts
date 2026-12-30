// Sentences and names of "Insights" that several of its charts share.
import type { Texts } from '../i18n/messages';
import type { PeriodLength } from './client';
import type { TranslateInsights } from './insightsTexts';
import { minPeriods, periodAfter, type Change } from './trends';

/** "last week" and "the week before", for the sentences about a change. */
export function lastTwo(by: PeriodLength, t: TranslateInsights): { readonly last: string; readonly before: string } {
  return { last: t(`insights.last.${by}`), before: t(`insights.before.${by}`) };
}

/** What to say when nothing changed. */
export function describeNoChange(kind: Exclude<Change<unknown>['kind'], 'more' | 'less'>, by: PeriodLength, t: TranslateInsights): string {
  return t(`insights.${kind}`, lastTwo(by, t));
}

const localDate = (day: string): Date => new Date(`${day}T00:00`);

/** "Week from Dec 7, 2026" or "December 2026". */
export function periodName(start: string, by: PeriodLength, texts: Texts): string {
  return by === 'month' ? texts.formatMonth(start.slice(0, 7)) : texts.t('inventory.basket.week', { date: texts.formatDate(localDate(start)) });
}

/** The names of the periods of a chart, whose last one is `current`. */
export function periodNames(starts: readonly string[], by: PeriodLength, current: string, texts: Texts): (index: number) => string {
  return (index) => (index === starts.length - 1 ? current : periodName(starts[index], by, texts));
}

/** When there are enough periods for a chart; null when there are. */
export function describeTooFew(starts: readonly string[], by: PeriodLength, texts: Texts, t: TranslateInsights): string | null {
  return starts.length === 0 || starts.length >= minPeriods
    ? null
    : t(`insights.soon.${by}`, { date: texts.formatDate(localDate(periodAfter(starts[0], minPeriods - 1, by))) });
}
