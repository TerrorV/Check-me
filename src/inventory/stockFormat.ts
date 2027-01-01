// Display helpers for stock amounts, movements and deductions, in the active language.
import type { Texts } from '../i18n/messages';
import { unitWord } from '../screens/amount';
import { isUnit, type ConsumptionProposal, type StockMovement } from './client';

/** The unit's word after `count` of it; a unit this client has no word for stays as InventoryService sends it. */
export function unitText(unit: string, count: number, texts: Texts): string {
  return isUnit(unit) ? unitWord(unit, count, texts) : unit;
}

/** "250 ml", "1.5 kg": any unit InventoryService sends; none for ''. */
export function formatQuantity(quantity: number, unit: string, texts: Texts): string {
  const number = texts.formatNumber(quantity);
  return unit === '' ? number : `${number} ${unitText(unit, quantity, texts)}`;
}

/** "+2 l", "−250 g": a movement as entered. */
export function formatChange(quantity: number, unit: string | null, texts: Texts): string {
  return `${quantity < 0 ? '−' : '+'}${formatQuantity(Math.abs(quantity), unit ?? '', texts)}`;
}

/** "ml or l": units to choose from. */
export function unitChoice(units: readonly string[], texts: Texts): string {
  return texts.formatChoice(units.map((unit) => unitText(unit, 2, texts)));
}

/** The time as the language writes it, or the raw text when it does not parse. */
export function formatWhen(iso: string, texts: Texts): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : texts.formatDateTime(date);
}

/** The note InventoryService itself writes on a deduction made from a recipe (RecipesService.ProposeAsync). */
const recipeNote = /^(.+) for (\d{1,9}) servings?$/;

function recipeTitle(note: string, { t }: Texts): string {
  const [, name, servings] = recipeNote.exec(note) ?? [];
  return name === undefined ? note : t('inventory.recipe.deduction', { name, count: Number(servings) });
}

/** What a deduction is called: its note, else its kind. */
export function proposalTitle({ kind, note }: Pick<ConsumptionProposal, 'kind' | 'note'>, texts: Texts): string {
  if (note === null) {
    return texts.t(`inventory.deduction.title.${kind}`);
  }
  return kind === 'recipe' ? recipeTitle(note, texts) : note;
}

/** What the history calls a movement. What an item was made with is a correction to InventoryService, and to people it was added. */
export function movementTitle({ reason, sourceRef, waste }: Pick<StockMovement, 'reason' | 'sourceRef' | 'waste'>, { t }: Texts): string {
  return t(waste === true ? 'inventory.useSoon.discard' : `inventory.movement.${sourceRef === 'item:create' ? 'intake' : reason}`);
}

/** A movement's note; a confirmed deduction passed its own on. */
export function movementNote({ note, sourceRef }: Pick<StockMovement, 'note' | 'sourceRef'>, texts: Texts): string | null {
  return note !== null && sourceRef?.startsWith('consumption:') === true ? recipeTitle(note, texts) : note;
}

/** The household's members, of whom one is `me`: who can have made a movement. */
export interface People {
  readonly me: string;
  readonly members: readonly { readonly accountId: string; readonly displayName: string }[];
}

/** Asks for them; null when there was no answer. */
export type LoadPeople = () => Promise<People | null>;

/** "by Ana": who made a movement. Null when nobody did (a job, or before there were accounts) or people are not known. */
export function movementMaker({ memberId }: Pick<StockMovement, 'memberId'>, people: People | null, { t }: Texts): string | null {
  if (memberId === null || people === null) {
    return null;
  }
  const name = people.members.find((member) => member.accountId === memberId)?.displayName;
  if (name === undefined) {
    return t('inventory.stock.byFormer');
  }
  return t('inventory.stock.by', { name: memberId === people.me ? t('account.you', { name }) : name });
}
