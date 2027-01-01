// Typed InventoryService client. Without accounts it talks to InventoryService directly with its API key (PLAN.md D11);
// with accounts to the gateway, which adds the key and says who is calling (D21, accounts-v1.md "Forwarded calls").
// Types come from src/inventory/schema.ts, generated from api/inventory-swagger.json (a copy of
// InventoryService.Client/swagger.json in the InventoryService repo) by `npm run gen:inventory-api`.
import createClient, { type Client } from 'openapi-fetch';
import { units, type Unit } from '../store/types';
import type { InsightsApi } from './insightsClient';
import type { components, paths } from './schema';
import type { InventorySettings } from './settings';

/** With accounts: the inventory of one household. */
export interface HouseholdInventory {
  readonly householdId: string;
  /** Sends a call in the name of whoever is signed in; there is no key in the browser. */
  readonly send: (request: Request) => Promise<Response>;
}

/** Where the inventory is and what opens it. */
export type InventoryConnection = InventorySettings | HouseholdInventory;

type Schemas = components['schemas'];
export type AssignIntakeRequest = Schemas['AssignIntakeRequest'];
export type IntakeStatus = Schemas['IntakeStatus'];
export type MovementReason = Schemas['MovementReason'];
export type ConsumptionKind = Schemas['ConsumptionKind'];
export type ConsumptionStatus = Schemas['ConsumptionStatus'];
export type ReorderMode = Schemas['ReorderMode'];
/** `toOrder`: a sale takes what goes in; `forStock`: a batch does, and adds the product to the stock (InventoryService PLAN D20). */
export type ProductionMode = Schemas['ProductionMode'];
export type ReorderSuggestionStatus = Schemas['ReorderSuggestionStatus'];
export type RecognitionMode = Schemas['RecognitionMode'];
/** The kinds of photos that have a model of their own; `auto`, where the photo says itself what it is, goes with `cart` (INV-102). */
export type ModelMode = Exclude<RecognitionMode, 'auto'>;
export const recognitionModes: readonly ModelMode[] = ['item', 'receipt', 'cart', 'shelf'];
/** Whose key photos are read with: the installation's, which it includes for households, or the household's own. */
export type RecognitionKeyChoice = Schemas['RecognitionKeyChoice'];

/** Body of a stock movement (POST /api/Items/{id}/movements). `quantity` is signed: + intake, - consumption and sale. */
export interface MovementRequest {
  readonly quantity: number;
  readonly unit: Unit;
  readonly reason: MovementReason;
  readonly note?: string;
  /** The best-before date of what comes in, YYYY-MM-DD. */
  readonly expiresAt?: string;
}

/** What there is of a new item, in its base unit, and its best-before date. */
export interface OpeningStock {
  readonly amount: number;
  readonly expiresAt?: string;
}

/** One row of an item's ledger (InventoryService PLAN D8). */
export interface StockMovement {
  readonly id: number;
  readonly itemId: number;
  /** Change in the item's base unit. */
  readonly delta: number;
  /** What was entered, in `enteredUnit` (signed like `delta`). */
  readonly enteredQuantity: number;
  readonly enteredUnit: Unit | null;
  readonly reason: MovementReason;
  /** Where it came from: `consumption:<proposal id>` for a confirmed deduction, `sale:<id>`, `batch:<id>`; null when entered by hand. */
  readonly sourceRef: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  /** The item's amount after this movement, in its base unit. */
  readonly amountAfter: number;
  /** The account that made it; null for a job, and for what was made without accounts. */
  readonly memberId: string | null;
  /** The best-before date of what came in, or the one date of what was thrown away: YYYY-MM-DD; absent without one. */
  readonly expiresAt?: string;
  /** It was thrown away; a movement of reason `consumption`. */
  readonly waste?: true;
}

/** What was thrown away of an item: of the stock with this date. */
export interface DiscardRequest {
  /** More than 0. */
  readonly quantity: number;
  readonly unit: Unit;
  /** YYYY-MM-DD */
  readonly expiresAt: string;
}

/** A purchase read from the shopping list, waiting to be put away. */
export interface IntakeEntry {
  readonly id: number;
  /** The list it was ticked off on; not told to staff of a business. */
  readonly listId?: string;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: string | null;
  /** The barcode the list item had when it was ticked off (InventoryService INV-072). */
  readonly barcode: string | null;
  readonly createdAt: string;
  /** Item that has the barcode, else one with the same name; a suggestion only, never assigned by itself. */
  readonly suggestedItemId: number | null;
}

/** What to use up of one item, in `unit` (a unit the item accepts; InventoryService PLAN D6). */
export interface ConsumptionLine {
  readonly itemId: number;
  readonly quantity: number;
  readonly unit: string;
}

/** A line as InventoryService stores it; replacing the lines gives every line a new id. */
export interface ProposalLine extends ConsumptionLine {
  readonly id: number;
}

/** Stock about to be used up (InventoryService PLAN D9); nothing changes until it is confirmed. */
export interface ConsumptionProposal {
  readonly id: number;
  readonly kind: ConsumptionKind;
  readonly note: string | null;
  readonly status: ConsumptionStatus;
  readonly createdAt: string;
  readonly lines: readonly ProposalLine[];
}

/** The item a recipe makes, and how much of it all of its lines together make (InventoryService PLAN D20). */
export interface RecipeProduct extends ConsumptionLine {
  readonly mode: ProductionMode;
}

/** A named recipe: its lines make `servings` servings, and `product` where it says so. */
export interface Recipe {
  readonly id: number;
  readonly name: string;
  readonly servings: number;
  readonly lines: readonly ProposalLine[];
  readonly product: RecipeProduct | null;
  /** What anything else costs, such as packaging or work, for one piece, kg or l of the product, or for one serving; absent for nothing. */
  readonly otherCost?: number;
}

/** A recipe as it is saved; that replaces all of an earlier one. */
export interface RecipeRequest {
  readonly name: string;
  readonly servings: number;
  readonly lines: readonly ConsumptionLine[];
  readonly product: RecipeProduct | null;
  /** As in `Recipe`: left out, the recipe has none from then on. */
  readonly otherCost?: number;
}

/** Something sold (InventoryService INV-105), written in one go. */
export interface SaleRequest {
  readonly items: readonly ConsumptionLine[];
  /** Also when something is short: what is there is taken, and the sale keeps what was missing. */
  readonly recordShort: boolean;
}

/** What something sold needed from stock: itself, or what goes into it when it is made to order. */
export interface SaleLine extends ConsumptionLine {
  /** Of `taken` and `missing`, which together are what was needed. */
  readonly baseUnit: string;
  readonly taken: number;
  readonly missing: number;
}

export interface SoldItem extends ConsumptionLine {
  /** Its name when it was sold. */
  readonly name: string;
  /** Made to order by this recipe; null when the item itself was taken. */
  readonly recipeId: number | null;
  readonly lines: readonly SaleLine[];
}

/** What a sale and a batch have in common. */
interface Recorded {
  readonly id: number;
  readonly createdAt: string;
  /** The account that recorded it; null without accounts. */
  readonly memberId: string | null;
  readonly undoneAt: string | null;
  readonly undoneByMemberId: string | null;
}

export interface Sale extends Recorded {
  readonly items: readonly SoldItem[];
  /** What was not there when it was sold, each item once. */
  readonly missing: readonly ConsumptionLine[];
}

/** Something made for stock (InventoryService INV-104). */
export interface BatchRequest {
  readonly recipeId: number;
  /** Go into stock; in the unit of the recipe's product. */
  readonly good: number;
  /** Use up material and add nothing. */
  readonly failed: number;
  /** YYYY-MM-DD */
  readonly expiresOn: string | null;
  /** Everything that was really used; null for the recipe's lines, scaled to good and failed together. */
  readonly lines: readonly ConsumptionLine[] | null;
}

export interface Batch extends Recorded {
  readonly recipeName: string;
  /** What was made. */
  readonly itemId: number;
  readonly good: number;
  readonly failed: number;
  readonly unit: string;
  readonly expiresOn: string | null;
  /** What was used. */
  readonly lines: readonly ConsumptionLine[];
  /** Absent when no price is known, and for a batch from before there were prices (InventoryService INV-111). */
  readonly cost?: BatchCost;
}

/** What a batch cost at the prices of when it was made, what failed included. */
export interface BatchCost {
  readonly currency: string;
  readonly total: number;
  /** For each good piece, kg or l; null when none was good. */
  readonly perPiece: number | null;
  /** False: a price was missing, so it cost more. */
  readonly complete: boolean;
}

/**
 * One short line of a 409 insufficient-stock: stock left for it after the lines before it, and what it takes, in
 * `baseUnit`. A short line leaves that stock to the lines after it.
 */
export interface Shortfall {
  /** Of a proposal only. */
  readonly lineId?: number;
  readonly itemId: number;
  readonly baseUnit: string;
  readonly available: number;
  readonly required: number;
}

/** The optional features this InventoryService has switched on (INV-080). */
export interface Capabilities {
  readonly productLookup: boolean;
  readonly recognition: boolean;
  /** The kinds of photos that can be recognised now; none from a server that does not say. */
  readonly modes: readonly RecognitionMode[];
  /** For a shelf, pictures of what is looked for can go along (INV-115). */
  readonly pictures: boolean;
  /** Null when the household uses its own key, or the installation includes no photos (INV-098). */
  readonly allowance: RecognitionAllowance | null;
}

/** The photos a household's plan includes in a month. */
export interface RecognitionAllowance {
  /** Such as `free`. */
  readonly plan: string;
  /** Null: no limit. */
  readonly limit: { readonly photos: number; readonly left: number } | null;
}

/** What a barcode is, as far as InventoryService knows (INV-071): a suggestion that saves typing. */
export interface Product {
  readonly name: string;
  /** What one pack holds, in `packUnit`; both null when unknown. */
  readonly packQuantity: number | null;
  readonly packUnit: Unit | null;
  /** `inventory`, or `openfoodfacts`: data that must be attributed where it is shown. */
  readonly source: string;
}

/** A product a photo seems to show (INV-080): a suggestion for the user to confirm. */
export interface RecognizedItem {
  readonly name: string;
  readonly quantity: number | null;
  /** Null when unknown, also when there is a quantity. */
  readonly unit: Unit | null;
  readonly barcode: string | null;
  /** The engine's own estimate, from 0 (a guess) to 1 (certain). */
  readonly confidence: number;
  /** On a receipt: what was paid for all of it, less a discount printed for it. Absent when it was not read (INV-109). */
  readonly paid?: number;
}

/** What a receipt says about itself (INV-109); what was not read is absent. */
export interface RecognizedReceipt {
  readonly shop?: string;
  /** YYYY-MM-DD. */
  readonly date?: string;
  /** ISO 4217, such as EUR. */
  readonly currency?: string;
  readonly total?: number;
}

/** Whether a photo shows what one of the names sent along asks for (INV-097); `unsure`: a person has to decide. */
export interface CandidateAnswer {
  /** The name's position among those sent. */
  readonly index: number;
  readonly answer: Schemas['CandidateAnswer'];
  /** The position in `Recognition.items` of the product meant; null for a no, and for a shelf. */
  readonly item: number | null;
  /** For a shelf only: what the photo shows there, such as brand and kind; null when the engine did not say. */
  readonly seen?: string | null;
  /** For a shelf only: one or more places where it is. There can be others. */
  readonly boxes?: readonly PhotoBox[];
}

/**
 * A place on a photo: its corners as fractions of the width and height of the photo as it is shown (INV-099). `pack`, for a
 * name that was sent with a picture: the very pack on it, or another product that also answers the name (INV-115).
 */
export type PhotoBox = Readonly<Schemas['RecognitionBox']>;

/** What the pack looks like that one of the names sent along stands for. */
export interface CandidatePicture {
  /** The name's position among those sent. */
  readonly index: number;
  /** JPEG, PNG or WebP, at most 200 KB (204,800 bytes). */
  readonly picture: Blob;
}

/** What a photo seems to show. */
export interface Recognition {
  /** What the photo shows, when it was sent as `auto`. */
  readonly kind?: 'item' | 'receipt' | 'cart';
  readonly items: readonly RecognizedItem[];
  /** One for each name sent along, for a shelf only those that were found; null when the server is too old to answer for them. */
  readonly answers: readonly CandidateAnswer[] | null;
  /** Only for a receipt, and only from a server that reads what was paid (INV-109). */
  readonly receipt?: RecognizedReceipt;
}

/** A line of a receipt to save. */
export interface ReceiptLineRequest {
  readonly name: string;
  readonly quantity?: number;
  readonly unit?: Unit;
  /** For all of it. */
  readonly paid?: number;
  /** The item it is known to be; without one it gets that of the entry. */
  readonly itemId?: number;
  /** The entry of a list that it ticked off. */
  readonly listId?: string;
  readonly sourceItemId?: string;
}

/** A receipt to save for the household (INV-110). Amounts have at most 2 decimals. */
export interface ReceiptRequest {
  readonly shop?: string;
  /** YYYY-MM-DD. */
  readonly day: string;
  readonly currency: string;
  readonly total: number;
  /** The text of its fiscal QR code: it is the same receipt when that is the same. */
  readonly fiscalId?: string;
  readonly lines: readonly ReceiptLineRequest[];
}

/** A receipt that is saved. */
export interface SavedReceipt {
  readonly id: number;
  /** The account that saved it; null without accounts. */
  readonly memberId: string | null;
}

/** What the user said: whether a product on a photo is what an entry of the list asks for. */
export type MatchAnswer = Readonly<Schemas['MatchAnswerEntry']>;

/** What is known of an engine's key; the key itself is never answered. */
export interface RecognitionEngineKey {
  /** Null for a key that is too short to show any of it. */
  readonly last4: string | null;
  readonly setAt: string | null;
  /** From RecognitionService's own configuration: it cannot be removed here, only replaced. */
  readonly isConfigured: boolean;
}

/** An engine RecognitionService can send photos to. */
export interface RecognitionEngine {
  readonly name: string;
  /** Such as `anthropic`. */
  readonly kind: string;
  readonly models: readonly string[];
  readonly needsKey: boolean;
  readonly key: RecognitionEngineKey | null;
}

export interface RecognitionChoice {
  readonly engine: string;
  readonly model: string;
}

/** What the admin of photo recognition chooses. */
export interface RecognitionChoices {
  /** Null: photos of this kind are not recognised. */
  readonly modes: Readonly<Record<ModelMode, RecognitionChoice | null>>;
  /** Null: no limit. */
  readonly monthlyPhotoLimit: number | null;
  /** Null: no limit. In the currency of the usage. */
  readonly monthlyCostLimit: number | null;
  /** Left out where the installation includes no photos, and in a change that is not about it. The rest is about the own key. */
  readonly usesKey?: RecognitionKeyChoice;
}

export interface RecognitionSettings extends RecognitionChoices {
  readonly engines: readonly RecognitionEngine[];
}

/** What was sent to engines in one month. */
export interface RecognitionUsage {
  /** YYYY-MM, in UTC. */
  readonly month: string;
  readonly photos: number;
  /** Of the photos whose cost is known. */
  readonly estimatedCost: number;
  readonly photosWithoutCost: number;
  /** Such as USD. */
  readonly currency: string;
}

export interface RecognitionTest {
  readonly ok: boolean;
  /** Why not, such as `key_refused`. */
  readonly code: string | null;
}

/**
 * Settings and usage of photo recognition (InventoryService INV-092, which passes them on to RecognitionService). A 401
 * with the code `unauthorized` is about the admin key; one without a code is about InventoryService's own key. For a
 * household they are its own and only its owners may call them; anyone else gets a 403 with the code `owner_only`.
 */
export interface RecognitionAdmin {
  getSettings(): Promise<InventoryResult<RecognitionSettings>>;
  /** Replaces modes and limits; the keys stay, and so does the choice of the key when it is left out. */
  saveChoices(choices: RecognitionChoices): Promise<InventoryResult<void>>;
  /** Sets or replaces the key, without trying it out. */
  setKey(engine: string, key: string): Promise<InventoryResult<void>>;
  /** Removes the key set here; one from the service's configuration counts again. */
  removeKey(engine: string): Promise<InventoryResult<void>>;
  /** A small real call to the provider. */
  test(engine: string): Promise<InventoryResult<RecognitionTest>>;
  /** The current month. */
  getUsage(): Promise<InventoryResult<RecognitionUsage>>;
}

export interface StockLocation {
  readonly id: number;
  readonly name: string;
}

export interface UnitConversion {
  readonly unit: Unit;
  readonly unitAmount: number;
  readonly baseAmount: number;
}

/** How much of an item is left with one best-before date (InventoryService PLAN D23). */
export interface StockPortion {
  /** YYYY-MM-DD; null for what has none. */
  readonly expiresAt: string | null;
  /** In the item's base unit. */
  readonly amount: number;
}

/** Stock of one item with one date that is near or past. */
export interface ExpiringStock {
  readonly itemId: number;
  readonly itemName: string;
  /** YYYY-MM-DD */
  readonly expiresAt: string;
  readonly amount: number;
  /** The item's base unit. */
  readonly unit: Unit;
  readonly locations: readonly StockLocation[];
}

/** How much of an item is used in an ordinary week, in its base unit. */
export interface UseBasis {
  readonly averagePerWeek: number;
  readonly unit: Unit;
}

/** The rhythm in which something is bought. */
export interface PurchasesBasis {
  /** YYYY-MM-DD */
  readonly last: string;
  /** For so many days the last purchase should do. */
  readonly days: number;
}

/** When something probably runs out (INV-114): worked out from what was used, else from its purchases. Days are YYYY-MM-DD. */
export interface ItemForecast {
  /** Names it in the calls about it. */
  readonly key: string;
  /** Null for what was only ever on a list. */
  readonly itemId: number | null;
  readonly name: string;
  /** All null while there is no estimate. */
  readonly runsOutOn: string | null;
  readonly earliest: string | null;
  readonly latest: string | null;
  /** The inventory says that there is none left. */
  readonly isOut: boolean;
  readonly use: UseBasis | null;
  readonly purchases: PurchasesBasis | null;
  /** A day that is still to come: until then somebody has enough of it. */
  readonly snoozedUntil: string | null;
  /** Nobody wants to hear about it. */
  readonly off: boolean;
}

export type StockAnswer = Schemas['StockAnswer'];

/** What there is no record of for a long time. */
export interface ForecastQuestion {
  readonly itemId: number;
  readonly name: string;
}

export interface Forecast {
  /** What runs out first comes first, what has no estimate last. */
  readonly items: readonly ItemForecast[];
  /** At most one a day. */
  readonly ask: ForecastQuestion | null;
}

export interface StockItem {
  readonly id: number;
  readonly name: string;
  readonly baseUnit: Unit;
  /** Current stock in the base unit. */
  readonly amount: number;
  /** Preferred unit for consumption and sale (InventoryService PLAN D7), when set. */
  readonly defaultConsumptionUnit: Unit | null;
  /** Units a movement into this item may use (InventoryService PLAN D6). */
  readonly allowedUnits: readonly Unit[];
  /** How much of the base unit an amount in another kind of unit is, such as 1 pcs = 60 g. */
  readonly conversions?: readonly UnitConversion[];
  readonly locations: readonly StockLocation[];
  /** Stock level, in the base unit, at or below which the item is reordered; null for none (InventoryService PLAN D10). */
  readonly reorderThreshold: number | null;
  readonly reorderMode: ReorderMode;
  /** The recipe that makes it, if one does. */
  readonly madeBy: { readonly recipeId: number; readonly recipeName: string; readonly mode: ProductionMode } | null;
  /** For one piece, kg or l, in the currency of the household; absent when it has none. */
  readonly sellingPrice?: number;
  /**
   * What is in stock by date, the oldest first, and last what has none; together they are `amount`. Whatever goes out takes
   * the oldest first. Absent from an InventoryService that does not keep dates apart (before INV-113).
   */
  readonly portions?: readonly StockPortion[];
  /** What is linked to it; absent for none. */
  readonly barcodes?: readonly string[];
}

/** An item's reorder settings as the user edits them; suggest and auto need a threshold. */
export interface ReorderSettings {
  readonly threshold: number | null;
  readonly mode: ReorderMode;
}

/** An item that ran low (INV-051/052): accept puts it on the shopping list, dismiss drops it. */
export interface ReorderSuggestion {
  readonly id: number;
  readonly itemId: number;
  /** The name put on the shopping list. */
  readonly name: string;
  /** Unit of `amount` and `threshold`: the item's base unit. */
  readonly baseUnit: string;
  /** Stock when the suggestion opened. */
  readonly amount: number;
  /** The threshold when the suggestion opened. */
  readonly threshold: number;
  readonly status: ReorderSuggestionStatus;
  /** False once stock went back above the threshold (or reorder was turned off). */
  readonly isOpen: boolean;
  readonly createdAt: string;
  readonly pushAttempts: number;
  /** Why the last push to the shopping list failed (`source_unavailable`, `list_not_found`, `invalid_request`), or null. */
  readonly lastPushError: string | null;
}

/** What a product is, for "Our basket" (InventoryService INV-106). */
export type FoodGroup = Schemas['FoodGroup'];
/** In the order they are shown. */
export const foodGroups: readonly FoodGroup[] = [
  ...(['vegetables', 'fruit', 'wholegrain', 'grains', 'legumesNuts', 'fish', 'meat', 'eggsDairy'] as const),
  ...(['sweets', 'fats', 'drinks', 'otherFood', 'notFood'] as const),
];

/** What was ticked off in a week: the different products, by name. */
export interface BasketWeek {
  /** Its Monday, YYYY-MM-DD. */
  readonly start: string;
  /** A group without products is left out. */
  readonly groups: Readonly<Partial<Record<FoodGroup, readonly string[]>>>;
  /** Nobody has said yet what these are. */
  readonly unsorted: readonly string[];
}

export interface Basket {
  /** Oldest first; the last one is the current week. One without purchases is there too. */
  readonly weeks: readonly BasketWeek[];
  readonly weeksWithPurchases: number;
}

/** The length of a period of trends: Monday to Sunday, or a calendar month. */
export type PeriodLength = Schemas['PeriodLength'];

/** A call that did not succeed. `status` 0 means no response (offline, wrong address, CORS). */
export interface InventoryFailure {
  readonly ok: false;
  readonly status: number;
  /** It was a call for a household: there is no address or key to check. */
  readonly ofHousehold?: true;
  readonly title?: string;
  readonly detail?: string;
  /** 422: the units the item accepts. */
  readonly allowedUnits?: readonly Unit[];
  /** 409: the entry's status on the server. */
  readonly entryStatus?: IntakeStatus;
  /**
   * 409: which conflict it is, such as `insufficient-stock`, `idempotency-key-conflict` or `barcode-taken`. Photo
   * recognition: a code of RecognitionService's contract, such as `limit_reached` (worded in src/photo/failures.ts).
   */
  readonly code?: string;
  /** 409 insufficient-stock: stock on hand and what the movement takes, in `baseUnit`. */
  readonly available?: number;
  readonly required?: number;
  readonly baseUnit?: Unit;
  /** 409 of a proposal: its status on the server. */
  readonly proposalStatus?: ConsumptionStatus;
  /** 409 insufficient-stock of a proposal, a sale or a batch: every short line. */
  readonly shortfalls?: readonly Shortfall[];
  /** 422: the unit that was refused. */
  readonly unit?: string;
  /** 409 barcode-taken: the barcode and the item it belongs to. */
  readonly barcode?: string;
  readonly itemName?: string;
  /** 409 recipe-product-taken: the recipe that makes the item. */
  readonly recipeName?: string;
  /** 409 `receipt-exists`: the receipt that has the same fiscal code, and when it was saved. */
  readonly receiptId?: number;
  readonly savedAt?: string;
  /** 409 of a reorder suggestion: its status and whether it is still open. */
  readonly suggestionStatus?: ReorderSuggestionStatus;
  readonly isOpen?: boolean;
}

export type InventoryResult<T> = { readonly ok: true; readonly value: T } | InventoryFailure;

export interface InventoryApi {
  getPendingIntake(): Promise<InventoryResult<IntakeEntry[]>>;
  getItems(): Promise<InventoryResult<StockItem[]>>;
  /**
   * A new item; without `stock` there is nothing of it. InventoryService takes a second one with the same name too, and
   * this has no key: after no answer, look whether it is there before sending it again.
   */
  createItem(name: string, baseUnit: Unit, stock?: OpeningStock): Promise<InventoryResult<StockItem>>;
  /** The item a barcode is linked to (InventoryService PLAN D14); 404 when there is none. */
  getItemByBarcode(barcode: string): Promise<InventoryResult<StockItem>>;
  getCapabilities(): Promise<InventoryResult<Capabilities>>;
  /** 404 when nobody knows the barcode, 503 when the product database does not answer. */
  getProduct(barcode: string): Promise<InventoryResult<Product>>;
  /**
   * What a photo (JPEG, PNG or WebP) shows; nothing is changed or stored. `candidates`: names to answer for, at most 500.
   * `language`: a BCP 47 tag; goods without a name to read on them, such as loose fruit, are named in it (INV-100;
   * no effect for a shelf). `pictures`: for a shelf only, at most 12, one for a name, and only when the capabilities say so.
   * 413 photo too large, 415 not such a file, 429 too many requests or the month's limit, 501 not set up, 502 the engine
   * failed, 504 it took too long; `code` says more. The engine may need a minute; an aborted call answers status 0.
   */
  recognize(
    photo: Blob,
    mode: RecognitionMode,
    candidates: readonly string[],
    language: string,
    signal?: AbortSignal,
    pictures?: readonly CandidatePicture[],
  ): Promise<InventoryResult<Recognition>>;
  /**
   * Remembers these for the household and applies them to its next photos, except those of a shelf (INV-101). The newest
   * answer for two names counts. 404 from an InventoryService without it.
   */
  rememberAnswers(answers: readonly MatchAnswer[]): Promise<InventoryResult<void>>;
  /**
   * Settings and usage of photo recognition. The admin key goes along with each call and is kept nowhere else; null for a
   * household, whose owners need none.
   */
  recognitionAdmin(adminKey: string | null): RecognitionAdmin;
  getLocations(): Promise<InventoryResult<StockLocation[]>>;
  assignIntake(entryId: number, request: AssignIntakeRequest): Promise<InventoryResult<{ readonly itemId: number }>>;
  dismissIntake(entryId: number): Promise<InventoryResult<void>>;
  /** The item's movements, oldest first. */
  getMovements(itemId: number): Promise<InventoryResult<StockMovement[]>>;
  /** Sending the same key and body again writes nothing and answers the first result. */
  recordMovement(itemId: number, request: MovementRequest, idempotencyKey: string): Promise<InventoryResult<StockMovement>>;
  /**
   * Records what was thrown away, with a key as for a movement. 409 `insufficient-stock`: `available` is what there is with
   * this date.
   */
  discard(itemId: number, request: DiscardRequest, idempotencyKey: string): Promise<InventoryResult<StockMovement>>;
  /**
   * What is past its date or expires within a week, on the device's calendar, the oldest date first; an item is there once
   * for each date. 404 from an InventoryService without it, 403 for staff.
   */
  getExpiring(): Promise<InventoryResult<ExpiringStock[]>>;
  /** What runs out when, by the device's calendar. 404 from an InventoryService without it, 403 for staff. */
  getForecast(): Promise<InventoryResult<Forecast>>;
  /** Nothing is said about it before this day; null takes that back, and `switchOffForecast` too. */
  snoozeForecast(key: string, until: string | null): Promise<InventoryResult<void>>;
  switchOffForecast(key: string): Promise<InventoryResult<void>>;
  /** What the household has of the item that `ask` names. `none` sets its stock to 0. */
  answerForecastQuestion(itemId: number, answer: StockAnswer): Promise<InventoryResult<void>>;
  /** Proposals with this status, oldest first. */
  getProposals(status: ConsumptionStatus): Promise<InventoryResult<ConsumptionProposal[]>>;
  /** Replaces every line of a proposed proposal. */
  replaceProposalLines(proposalId: number, lines: readonly ConsumptionLine[]): Promise<InventoryResult<ConsumptionProposal>>;
  /** Writes one movement per line, all or none; confirming again writes nothing. */
  confirmProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>>;
  rejectProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>>;
  /** Every recipe, by name. */
  getRecipes(): Promise<InventoryResult<Recipe[]>>;
  getRecipe(recipeId: number): Promise<InventoryResult<Recipe>>;
  /**
   * 400: not valid, or an item is missing. 409 `recipe-name-taken`; `recipe-product-taken`: another recipe makes the
   * item. 422: an item cannot be measured in its unit; the answer does not say which.
   */
  createRecipe(request: RecipeRequest): Promise<InventoryResult<Recipe>>;
  /** Fails as `createRecipe` does, and with 404 when the recipe is gone. */
  replaceRecipe(recipeId: number, request: RecipeRequest): Promise<InventoryResult<Recipe>>;
  /** The item it makes stays, and so do deductions made from it. */
  deleteRecipe(recipeId: number): Promise<InventoryResult<void>>;
  /** A new proposal of kind recipe, the recipe's lines scaled to `servings`. */
  proposeRecipe(recipeId: number, servings: number): Promise<InventoryResult<ConsumptionProposal>>;
  /** Every sale, newest first. */
  getSales(): Promise<InventoryResult<Sale[]>>;
  /**
   * Records a sale, all of it or nothing. Sending the same key and body again writes nothing and answers the first
   * result. 409 `insufficient-stock` with `shortfalls` unless `recordShort`; `recipe-empty`: something is made to order
   * of items that were all deleted. 400: not valid, or an item is missing.
   */
  createSale(request: SaleRequest, idempotencyKey: string): Promise<InventoryResult<Sale>>;
  /** Gives back what the sale took; undoing it again writes nothing. */
  undoSale(saleId: number): Promise<InventoryResult<Sale>>;
  /** Every batch, newest first. */
  getBatches(): Promise<InventoryResult<Batch[]>>;
  /**
   * Records a batch, all of it or nothing, with a key as for a sale. 409 `insufficient-stock` with `shortfalls`,
   * `recipe-not-for-stock` or `recipe-empty`. 400: not valid, or the recipe or an item is missing.
   */
  createBatch(request: BatchRequest, idempotencyKey: string): Promise<InventoryResult<Batch>>;
  /** 409 `insufficient-stock`: some of what it made is no longer there; `batch-product-deleted`. Undoing it again writes nothing. */
  undoBatch(batchId: number): Promise<InventoryResult<Batch>>;
  /** Open reorder suggestions (any status), oldest first. */
  getReorderSuggestions(): Promise<InventoryResult<ReorderSuggestion[]>>;
  /** Puts the item on the shopping list: answers `pushed`, or `queued` when the list could not take it yet. Accepting again adds nothing. */
  acceptReorderSuggestion(suggestionId: number): Promise<InventoryResult<ReorderSuggestion>>;
  dismissReorderSuggestion(suggestionId: number): Promise<InventoryResult<ReorderSuggestion>>;
  /** Sets the item's reorder threshold and mode, and changes nothing else of it. */
  updateReorderSettings(itemId: number, settings: ReorderSettings): Promise<InventoryResult<StockItem>>;
  /**
   * Whether the household has "Our basket" switched on; only then do names of products go to photo recognition, to be
   * sorted. 404 from an InventoryService without it.
   */
  getBasketEnabled(): Promise<InventoryResult<boolean>>;
  setBasketEnabled(enabled: boolean): Promise<InventoryResult<void>>;
  /** This many weeks up to the current one, in the device's time zone. Reading it has new names sorted, in the background. */
  getBasket(weeks: number): Promise<InventoryResult<Basket>>;
  /** What a member says about a product counts before anything else, for earlier purchases too. */
  setFoodGroup(name: string, group: FoodGroup): Promise<InventoryResult<void>>;
  /**
   * The calls that only some pages need, which the start does not carry: `create` is `createInsightsApi`, for "Insights" and
   * the prices of an item, or `createStockApi` of the portal for businesses.
   */
  insights<Api extends object = InsightsApi>(create: (calls: InventoryCalls) => Api): Api;
  /** Succeeds when this InventoryService keeps receipts; one from before INV-110 answers 404. */
  findReceipts(): Promise<InventoryResult<void>>;
  getReceipt(receiptId: number): Promise<InventoryResult<SavedReceipt>>;
  /**
   * Saves a receipt, with a key as for a sale. 409 `receipt-exists` with `receiptId` and `savedAt`: the household has the
   * one with this fiscal code already. 400: not valid.
   */
  createReceipt(request: ReceiptRequest, idempotencyKey: string): Promise<InventoryResult<SavedReceipt>>;
  /** For good, with its lines; 404 when it is gone. */
  deleteReceipt(receiptId: number): Promise<InventoryResult<void>>;
}

export function isUnit(value: unknown): value is Unit {
  return typeof value === 'string' && (units as readonly string[]).includes(value);
}

function knownUnits(values: readonly (string | null | undefined)[] | null | undefined): Unit[] {
  return units.filter((u) => values?.includes(u) === true);
}

function toLocation(location: Schemas['Location']): StockLocation {
  return { id: location.id ?? 0, name: location.name ?? '' };
}

function toConversion({ unit, unitAmount, baseAmount }: Schemas['ItemUnitConversion']): UnitConversion[] {
  return isUnit(unit) && unitAmount !== undefined && baseAmount !== undefined ? [{ unit, unitAmount, baseAmount }] : [];
}

export function toStockItem(item: Schemas['Item']): StockItem {
  const baseUnit = isUnit(item.baseUnit) ? item.baseUnit : 'pcs';
  const allowed = knownUnits(item.allowedUnits);
  const barcodes = (item.barcodes ?? []).flatMap(({ code }) => code ?? []);
  return {
    id: item.id ?? 0,
    name: item.name ?? '',
    baseUnit,
    amount: item.amount ?? 0,
    defaultConsumptionUnit: isUnit(item.defaultConsumptionUnit) ? item.defaultConsumptionUnit : null,
    allowedUnits: allowed.length > 0 ? allowed : [baseUnit],
    ...(item.conversions != null && item.conversions.length > 0 && { conversions: item.conversions.flatMap(toConversion) }),
    locations: (item.locations ?? []).map(toLocation),
    reorderThreshold: item.reorderThreshold ?? null,
    // InventoryService always answers a mode; its default is suggest with a threshold, else off (PLAN D10).
    reorderMode: item.reorderMode ?? (item.reorderThreshold != null ? 'suggest' : 'off'),
    madeBy:
      item.madeBy == null
        ? null
        : { recipeId: item.madeBy.recipeId ?? 0, recipeName: item.madeBy.recipeName ?? '', mode: item.madeBy.mode ?? 'forStock' },
    ...(item.sellingPrice != null && { sellingPrice: item.sellingPrice }),
    ...(item.portions != null && { portions: item.portions.map(({ expiresAt, amount }) => ({ expiresAt: expiresAt ?? null, amount: amount ?? 0 })) }),
    ...(barcodes.length > 0 && { barcodes }),
  };
}

function toExpiring({ itemId, itemName, expiresAt, amount, unit, locations }: Schemas['ExpiringStock']): ExpiringStock {
  return {
    itemId: itemId ?? 0,
    itemName: itemName ?? '',
    expiresAt: expiresAt ?? '',
    amount: amount ?? 0,
    unit: isUnit(unit) ? unit : 'pcs',
    locations: (locations ?? []).map(toLocation),
  };
}

function toForecast({ key, itemId, name, runsOutOn, earliest, latest, isOut, use, purchases, snoozedUntil, off }: Schemas['ItemForecast']): ItemForecast {
  return {
    key: key ?? '',
    itemId: itemId ?? null,
    name: name ?? '',
    runsOutOn: runsOutOn ?? null,
    earliest: earliest ?? null,
    latest: latest ?? null,
    isOut: isOut === true,
    use: use && isUnit(use.unit) ? { averagePerWeek: use.averagePerWeek ?? 0, unit: use.unit } : null,
    purchases: purchases && purchases.last !== undefined ? { last: purchases.last, days: purchases.days ?? 0 } : null,
    snoozedUntil: snoozedUntil ?? null,
    off: off === true,
  };
}

function toProduct(product: Schemas['Product']): Product {
  const packUnit = isUnit(product.packUnit) ? product.packUnit : null;
  const packQuantity = packUnit === null ? null : (number(product.packQuantity) ?? null);
  return {
    name: product.name ?? '',
    packQuantity,
    packUnit: packQuantity === null ? null : packUnit,
    source: product.source ?? '',
  };
}

function toRecognizedItem(item: Schemas['RecognitionItem']): RecognizedItem {
  const quantity = number(item.quantity) ?? null;
  return {
    name: item.name ?? '',
    quantity,
    unit: quantity !== null && isUnit(item.unit) ? item.unit : null,
    barcode: text(item.barcode) ?? null,
    confidence: item.confidence ?? 0,
    ...picked(item, ['paid'], number),
  };
}

const toReceipt = (receipt: Schemas['RecognitionReceipt']): RecognizedReceipt => ({
  ...picked(receipt, ['shop', 'date', 'currency'], text),
  ...picked(receipt, ['total'], number),
});

const toSavedReceipt = ({ id, memberId }: Schemas['Receipt']): SavedReceipt => ({ id: id ?? 0, memberId: memberId ?? null });

function toChoice(choice: Schemas['RecognitionModeEngine'] | null | undefined): RecognitionChoice | null {
  const engine = text(choice?.engine);
  const model = text(choice?.model);
  return engine === undefined || model === undefined ? null : { engine, model };
}

function toAnswer({ index, answer, item, seen, boxes }: Schemas['RecognitionCandidate']): CandidateAnswer {
  return { index, answer, item: item ?? null, ...(boxes != null && { seen: text(seen) ?? null, boxes }) };
}

function toAllowance(allowance: Schemas['RecognitionAllowance'] | null | undefined): RecognitionAllowance | null {
  if (allowance == null) {
    return null;
  }
  const { plan, unlimited, photos, left } = allowance;
  return { plan: plan ?? '', limit: unlimited || photos == null || left == null ? null : { photos, left } };
}

function toEngine({ name, kind, models, needsKey, key }: Schemas['RecognitionEngine']): RecognitionEngine {
  return {
    name: name ?? '',
    kind: kind ?? '',
    models: models ?? [],
    needsKey,
    key: key == null ? null : { last4: text(key.last4) ?? null, setAt: text(key.setAt) ?? null, isConfigured: key.source === 'configuration' },
  };
}

function toRecognitionSettings({ engines, modes, usesKey, ...limits }: Schemas['RecognitionSettings']): RecognitionSettings {
  return {
    engines: (engines ?? []).map(toEngine),
    modes: { item: toChoice(modes.item), receipt: toChoice(modes.receipt), cart: toChoice(modes.cart), shelf: toChoice(modes.shelf) },
    monthlyPhotoLimit: limits.monthlyPhotoLimit ?? null,
    monthlyCostLimit: limits.monthlyCostLimit ?? null,
    ...(usesKey != null && { usesKey }),
  };
}

/** The body of PUT /api/recognition/settings: what is off or has no limit is left out. */
function fromChoices({ modes, monthlyPhotoLimit, monthlyCostLimit, usesKey }: RecognitionChoices): Schemas['RecognitionSettingsUpdate'] {
  return {
    modes: {
      ...(modes.item !== null && { item: modes.item }),
      ...(modes.receipt !== null && { receipt: modes.receipt }),
      ...(modes.cart !== null && { cart: modes.cart }),
      ...(modes.shelf !== null && { shelf: modes.shelf }),
    },
    ...(monthlyPhotoLimit !== null && { monthlyPhotoLimit }),
    ...(monthlyCostLimit !== null && { monthlyCostLimit }),
    ...(usesKey !== undefined && { usesKey }),
  };
}

/** The multipart body of POST /api/recognition; `candidates` is repeated for each name, and `picture`, named by the position of its name. */
function recognitionForm(
  photo: Blob,
  mode: RecognitionMode,
  candidates: readonly string[],
  language: string,
  pictures: readonly CandidatePicture[],
): FormData {
  const form = new FormData();
  form.append('image', photo, 'photo');
  form.append('mode', mode);
  form.append('language', language);
  for (const name of candidates) {
    form.append('candidates', name);
  }
  for (const { index, picture } of pictures) {
    form.append('picture', picture, `${index}`);
  }
  return form;
}

export function fromRecipe({ name, servings, lines, product, otherCost }: RecipeRequest): Schemas['RecipeBody'] {
  return {
    name,
    servings,
    lines: lines.map(({ itemId, quantity, unit }) => ({ itemId, quantity, unit })),
    ...(product !== null && { product }),
    ...(otherCost !== undefined && { otherCost }),
  };
}

/** InventoryService takes no more of them in one call. */
const maxAnswers = 100;

function toSuggestion(suggestion: Schemas['ReorderSuggestion']): ReorderSuggestion {
  return {
    id: suggestion.id ?? 0,
    itemId: suggestion.itemId ?? 0,
    name: suggestion.name ?? '',
    baseUnit: suggestion.baseUnit ?? '',
    amount: suggestion.amount ?? 0,
    threshold: suggestion.threshold ?? 0,
    status: suggestion.status ?? 'suggested',
    isOpen: suggestion.isOpen ?? true,
    createdAt: suggestion.createdAt ?? '',
    pushAttempts: suggestion.pushAttempts ?? 0,
    lastPushError: text(suggestion.lastPushError) ?? null,
  };
}

function toIntakeEntry(entry: Schemas['IntakeEntry']): IntakeEntry {
  return {
    id: entry.id ?? 0,
    ...(entry.listId !== undefined && { listId: entry.listId }),
    name: entry.name ?? '',
    quantity: entry.quantity ?? null,
    unit: entry.unit ?? null,
    barcode: text(entry.barcode) ?? null,
    createdAt: entry.createdAt ?? '',
    suggestedItemId: entry.suggestedItemId ?? null,
  };
}

function toMovement(movement: Schemas['StockMovement']): StockMovement {
  return {
    id: movement.id ?? 0,
    itemId: movement.itemId ?? 0,
    delta: movement.delta ?? 0,
    enteredQuantity: movement.enteredQuantity ?? 0,
    enteredUnit: isUnit(movement.enteredUnit) ? movement.enteredUnit : null,
    reason: movement.reason ?? 'correction',
    sourceRef: text(movement.sourceRef) ?? null,
    note: text(movement.note) ?? null,
    createdAt: movement.createdAt ?? '',
    amountAfter: movement.amountAfter ?? 0,
    memberId: text(movement.memberId) ?? null,
    ...picked(movement, ['expiresAt'], text),
    ...(movement.waste === true && { waste: true }),
  };
}

function toLine(line: Schemas['ConsumptionProposalLine'] | Schemas['RecipeLine']): ProposalLine {
  return { id: line.id ?? 0, itemId: line.itemId ?? 0, quantity: line.quantity ?? 0, unit: line.unit ?? '' };
}

function toProposal(proposal: Schemas['ConsumptionProposal']): ConsumptionProposal {
  return {
    id: proposal.id ?? 0,
    kind: proposal.kind ?? 'manual',
    note: text(proposal.note) ?? null,
    status: proposal.status ?? 'proposed',
    createdAt: proposal.createdAt ?? '',
    lines: (proposal.lines ?? []).map(toLine),
  };
}

export function toRecipe({ product, ...recipe }: Schemas['Recipe']): Recipe {
  return {
    id: recipe.id ?? 0,
    name: recipe.name ?? '',
    servings: recipe.servings ?? 1,
    lines: (recipe.lines ?? []).map(toLine),
    product: product == null ? null : { itemId: product.itemId ?? 0, quantity: product.quantity ?? 0, unit: product.unit ?? '', mode: product.mode ?? 'forStock' },
    ...(recipe.otherCost != null && { otherCost: recipe.otherCost }),
  };
}

function toRecorded(record: Schemas['Sale'] | Schemas['Batch']): Recorded {
  return {
    id: record.id ?? 0,
    createdAt: record.createdAt ?? '',
    memberId: text(record.memberId) ?? null,
    undoneAt: text(record.undoneAt) ?? null,
    undoneByMemberId: text(record.undoneByMemberId) ?? null,
  };
}

function toUsed({ itemId, quantity, unit }: Pick<Schemas['BatchLine'], 'itemId' | 'quantity' | 'unit'>): ConsumptionLine {
  return { itemId: itemId ?? 0, quantity: quantity ?? 0, unit: unit ?? '' };
}

function toSale(sale: Schemas['Sale']): Sale {
  return {
    ...toRecorded(sale),
    items: (sale.items ?? []).map((item) => ({
      ...toUsed(item),
      name: item.itemName ?? '',
      recipeId: item.recipeId ?? null,
      lines: (item.lines ?? []).map((line) => ({
        ...toUsed(line),
        baseUnit: line.baseUnit ?? '',
        taken: line.taken ?? 0,
        missing: line.missing ?? 0,
      })),
    })),
    missing: (sale.missing ?? []).map(({ itemId, quantity, baseUnit }) => toUsed({ itemId, quantity, unit: baseUnit })),
  };
}

function toBatch({ cost, ...batch }: Schemas['Batch']): Batch {
  return {
    ...toRecorded(batch),
    recipeName: batch.recipeName ?? '',
    itemId: batch.itemId ?? 0,
    good: batch.good ?? 0,
    failed: batch.failed ?? 0,
    unit: batch.unit ?? '',
    expiresOn: text(batch.expiresOn) ?? null,
    lines: (batch.lines ?? []).map(toUsed),
    ...(cost != null && { cost: { currency: cost.currency ?? '', total: cost.total ?? 0, perPiece: cost.perPiece ?? null, complete: cost.complete ?? false } }),
  };
}

function toBasketWeek({ start, groups, unsorted }: Schemas['BasketWeek']): BasketWeek {
  const isKnown = ({ group }: Schemas['BasketGroup']): boolean => group !== undefined && foodGroups.includes(group);
  const all = groups ?? [];
  return {
    start: start ?? '',
    groups: Object.fromEntries(all.filter(isKnown).map(({ group, products }) => [group, products ?? []])),
    // Also those of a group that this client does not know.
    unsorted: [...(unsorted ?? []), ...all.filter((x) => !isKnown(x)).flatMap(({ products }) => products ?? [])],
  };
}

function toBasket({ weeks, weeksWithPurchases }: Schemas['Basket']): Basket {
  return { weeks: (weeks ?? []).map(toBasketWeek), weeksWithPurchases: weeksWithPurchases ?? 0 };
}

function toShortfall(value: unknown): Shortfall | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const row = value as Record<string, unknown>;
  const lineId = number(row.lineId);
  const itemId = number(row.itemId);
  const available = number(row.available);
  const required = number(row.required);
  if (itemId === undefined || available === undefined || required === undefined) {
    return undefined;
  }
  return { ...(lineId !== undefined && { lineId }), itemId, available, required, baseUnit: typeof row.baseUnit === 'string' ? row.baseUnit : '' };
}

const consumptionStatuses: readonly ConsumptionStatus[] = ['proposed', 'confirmed', 'rejected'];
const suggestionStatuses: readonly ReorderSuggestionStatus[] = ['suggested', 'queued', 'pushed', 'dismissed'];

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** The fields that `read` can read; the others are left out. */
function picked<Key extends string, T>(from: Readonly<Partial<Record<Key, unknown>>>, keys: readonly Key[], read: (value: unknown) => T | undefined): Partial<Record<Key, T>> {
  const fields = keys.map((key) => [key, read(from[key])] as const);
  return Object.fromEntries(fields.filter(([, value]) => value !== undefined)) as Partial<Record<Key, T>>;
}

/**
 * Reads a ProblemDetails body (with the 409 and 422 extensions) into a failure. A plain text body (PUT of an item
 * answers 400 with the reason as text) becomes the detail.
 */
export function failureFrom(status: number, body: unknown): InventoryFailure {
  if (typeof body === 'string') {
    const detail = text(body);
    return { ok: false, status, ...(detail !== undefined && { detail }) };
  }
  const problem = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const allowed = Array.isArray(problem.allowedUnits) ? knownUnits(problem.allowedUnits as unknown[] as string[]) : undefined;
  const entryStatus = problem.entryStatus;
  const proposalStatus = consumptionStatuses.find((s) => s === problem.proposalStatus);
  const suggestionStatus = suggestionStatuses.find((s) => s === problem.suggestionStatus);
  const shortfalls = Array.isArray(problem.shortfalls)
    ? problem.shortfalls.map(toShortfall).filter((s): s is Shortfall => s !== undefined)
    : undefined;
  return {
    ok: false,
    status,
    ...picked(problem, ['title', 'detail', 'code', 'unit', 'barcode', 'itemName', 'recipeName', 'savedAt'], text),
    ...picked(problem, ['available', 'required', 'receiptId'], number),
    ...(allowed !== undefined && { allowedUnits: allowed }),
    ...((entryStatus === 'pending' || entryStatus === 'assigned' || entryStatus === 'dismissed') && { entryStatus }),
    ...(isUnit(problem.baseUnit) && { baseUnit: problem.baseUnit }),
    ...(proposalStatus !== undefined && { proposalStatus }),
    ...(shortfalls !== undefined && shortfalls.length > 0 && { shortfalls }),
    ...(suggestionStatus !== undefined && { suggestionStatus }),
    ...(typeof problem.isOpen === 'boolean' && { isOpen: problem.isOpen }),
  };
}

/** Makes the calls; a failure says when it was one for a household. */
function callsFor(ofHousehold: boolean) {
  const failed = (failure: InventoryFailure): InventoryFailure => (ofHousehold ? { ...failure, ofHousehold } : failure);
  return {
    call: async <T, R>(
      request: () => Promise<{ data?: T; error?: unknown; response: Response }>,
      map: (data: T) => R,
    ): Promise<InventoryResult<R>> => {
      let result: { data?: T; error?: unknown; response: Response };
      try {
        result = await request();
      } catch {
        return failed({ ok: false, status: 0 });
      }
      if (result.response.ok && result.data !== undefined) {
        return { ok: true, value: map(result.data) };
      }
      return failed(failureFrom(result.response.status, result.error));
    },
    /** A call that answers 204, without a body. */
    callEmpty: async (request: () => Promise<{ error?: unknown; response: Response }>): Promise<InventoryResult<void>> => {
      try {
        const { error, response } = await request();
        return response.ok ? { ok: true, value: undefined } : failed(failureFrom(response.status, error));
      } catch {
        return failed({ ok: false, status: 0 });
      }
    },
  };
}

/** What the calls are made with. */
export interface InventoryCalls extends ReturnType<typeof callsFor> {
  readonly client: Client<paths>;
  /**
   * InventoryService only replaces a whole item (a changed amount even becomes a correction), so this reads the item and
   * writes back at once exactly what was read, with this change.
   */
  readonly changeItem: (itemId: number, change: (item: Schemas['Item']) => Partial<Schemas['Item']>) => Promise<InventoryResult<StockItem>>;
}

/** Reads something by weeks or months in the time zone of the device. */
export async function inOwnZone<T>(read: (zone: { readonly timeZone?: string }) => Promise<InventoryResult<T>>): Promise<InventoryResult<T>> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions() as { readonly timeZone?: string };
  const result = await read(timeZone === undefined ? {} : { timeZone });
  // A browser can name a zone that the server does not know, such as Etc/Unknown. Days in UTC are close enough then.
  return !result.ok && result.status === 400 && timeZone !== undefined ? read({}) : result;
}

/** The server's address without trailing slashes. */
export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * @param connection Address and API key from the settings screen (kept in this browser only), or a household.
 * @param fetchImpl For the first kind; injected in tests, defaults to the browser's fetch.
 */
export function createInventoryApi(
  connection: InventoryConnection,
  fetchImpl: (input: Request) => Promise<Response> = (input) => fetch(input),
): InventoryApi {
  const ofHousehold = 'householdId' in connection;
  const calls = callsFor(ofHousehold);
  const { call, callEmpty } = calls;
  const client = createClient<paths>(
    ofHousehold
      ? {
          baseUrl: `${window.location.origin}/parties/${encodeURIComponent(connection.householdId)}/inventory`,
          cache: 'no-store',
          fetch: connection.send,
        }
      : { baseUrl: normalizeBaseUrl(connection.baseUrl), headers: { 'X-Api-Key': connection.apiKey }, fetch: fetchImpl },
  );
  const changeItem: InventoryCalls['changeItem'] = async (itemId, change) => {
    const current = await call(
      () => client.GET('/api/Items/{id}', { params: { path: { id: itemId } } }),
      (item) => item,
    );
    if (!current.ok) {
      return current;
    }
    const readOnly = ['allowedUnits', 'barcodes', 'madeBy', 'portions', 'priceUnit'];
    const item = Object.fromEntries(Object.entries(current.value).filter(([key]) => !readOnly.includes(key))) as Schemas['Item'];
    return call(() => client.PUT('/api/Items/{id}', { params: { path: { id: itemId } }, body: { ...item, id: itemId, ...change(item) } }), toStockItem);
  };
  return {
    getPendingIntake: () =>
      call(
        () => client.GET('/api/intake', { params: { query: { status: 'pending' } } }),
        (entries) => entries.map(toIntakeEntry),
      ),
    getItems: () =>
      call(
        () => client.GET('/api/Items'),
        (items) => items.map(toStockItem),
      ),
    createItem: (name, baseUnit, stock = { amount: 0 }) => call(() => client.POST('/api/Items', { body: { name, baseUnit, ...stock } }), toStockItem),
    getItemByBarcode: (barcode) =>
      call(
        () => client.GET('/api/Items/by-barcode/{code}', { params: { path: { code: barcode } } }),
        toStockItem,
      ),
    getCapabilities: () =>
      call(
        () => client.GET('/api/capabilities'),
        (capabilities) => ({
          productLookup: capabilities.productLookup === true,
          recognition: capabilities.recognition === true,
          modes: ([...recognitionModes, 'auto'] as const).filter((mode) => capabilities.recognitionModes?.includes(mode)),
          pictures: capabilities.recognitionPictures === true,
          allowance: toAllowance(capabilities.recognitionAllowance),
        }),
      ),
    getProduct: (barcode) =>
      call(() => client.GET('/api/products/{barcode}', { params: { path: { barcode } } }), toProduct),
    recognize: (photo, mode, candidates, language, signal, pictures = []) =>
      call(
        () =>
          client.POST('/api/recognition', {
            // The generated type has the file as a string; the form below is what is sent.
            body: { image: '', mode },
            bodySerializer: () => recognitionForm(photo, mode, candidates, language, pictures),
            signal,
          }),
        (result) => ({
          ...(result.kind != null && { kind: result.kind }),
          items: (result.items ?? []).map(toRecognizedItem),
          answers: result.candidates?.map(toAnswer) ?? null,
          ...(result.receipt != null && { receipt: toReceipt(result.receipt) }),
        }),
      ),
    rememberAnswers: async (answers) => {
      for (let start = 0; start < answers.length; start += maxAnswers) {
        const body = { answers: answers.slice(start, start + maxAnswers) };
        const result = await callEmpty(() => client.PUT('/api/recognition/answers', { body }));
        if (!result.ok) {
          return result;
        }
      }
      return { ok: true, value: undefined };
    },
    recognitionAdmin: (adminKey) => {
      if (!__FEATURE_RECOGNITION__) {
        throw new Error('This build has no photo recognition');
      }
      const headers = adminKey === null ? {} : { 'X-Admin-Key': adminKey };
      const of = (engine: string) => ({ headers, params: { path: { engine } } });
      return {
        getSettings: () => call(() => client.GET('/api/recognition/settings', { headers }), toRecognitionSettings),
        saveChoices: (choices) =>
          callEmpty(() => client.PUT('/api/recognition/settings', { headers, body: fromChoices(choices) })),
        setKey: (engine, key) =>
          callEmpty(() => client.PUT('/api/recognition/settings/engines/{engine}/key', { ...of(engine), body: { key } })),
        removeKey: (engine) => callEmpty(() => client.DELETE('/api/recognition/settings/engines/{engine}/key', of(engine))),
        test: (engine) =>
          call(
            () => client.POST('/api/recognition/settings/engines/{engine}/test', of(engine)),
            ({ ok, code }) => ({ ok, code: text(code) ?? null }),
          ),
        getUsage: () =>
          call(
            () => client.GET('/api/recognition/usage', { headers }),
            ({ month, photos, estimatedCost, photosWithoutCost, currency }) => ({
              ...{ month: month ?? '', photos, estimatedCost, photosWithoutCost },
              currency: currency ?? '',
            }),
          ),
      };
    },
    getLocations: () =>
      call(
        () => client.GET('/api/Locations'),
        (locations) => locations.map(toLocation),
      ),
    assignIntake: (entryId, request) =>
      call(
        () => client.POST('/api/intake/{id}/assign', { params: { path: { id: entryId } }, body: request }),
        (response) => ({ itemId: response.movement?.itemId ?? 0 }),
      ),
    dismissIntake: (entryId) =>
      call(
        () => client.POST('/api/intake/{id}/dismiss', { params: { path: { id: entryId } } }),
        () => undefined,
      ),
    getMovements: (itemId) =>
      call(
        () => client.GET('/api/Items/{id}/movements', { params: { path: { id: itemId } } }),
        (movements) => movements.map(toMovement),
      ),
    recordMovement: (itemId, request, idempotencyKey) =>
      call(
        () =>
          client.POST('/api/Items/{id}/movements', {
            params: { path: { id: itemId }, header: { 'Idempotency-Key': idempotencyKey } },
            body: {
              quantity: request.quantity,
              unit: request.unit,
              reason: request.reason,
              ...(request.note !== undefined && { note: request.note }),
              ...(request.expiresAt !== undefined && { expiresAt: request.expiresAt }),
            },
          }),
        toMovement,
      ),
    discard: (itemId, { quantity, unit, expiresAt }, idempotencyKey) =>
      call(
        () =>
          client.POST('/api/Items/{id}/discard', {
            params: { path: { id: itemId }, header: { 'Idempotency-Key': idempotencyKey } },
            body: { quantity, unit, expiresAt },
          }),
        toMovement,
      ),
    getExpiring: () =>
      inOwnZone((zone) =>
        call(
          () => client.GET('/api/expiring', { params: { query: { days: 7, ...zone } } }),
          (stock) => stock.map(toExpiring),
        ),
      ),
    getForecast: () =>
      inOwnZone((zone) =>
        call(
          () => client.GET('/api/forecast', { params: { query: zone } }),
          ({ items, ask }) => ({
            items: (items ?? []).map(toForecast),
            ask: ask?.itemId === undefined ? null : { itemId: ask.itemId, name: ask.name ?? '' },
          }),
        ),
      ),
    snoozeForecast: (key, until) => callEmpty(() => client.PUT('/api/forecast/{key}/snooze', { params: { path: { key } }, body: { until } })),
    switchOffForecast: (key) => callEmpty(() => client.PUT('/api/forecast/{key}/off', { params: { path: { key } } })),
    answerForecastQuestion: (itemId, answer) => callEmpty(() => client.POST('/api/forecast/ask', { body: { itemId, answer } })),
    getProposals: (status) =>
      call(
        () => client.GET('/api/consumption/proposals', { params: { query: { status } } }),
        (proposals) => proposals.map(toProposal),
      ),
    replaceProposalLines: (proposalId, lines) =>
      call(
        () =>
          client.PUT('/api/consumption/proposals/{id}/lines', {
            params: { path: { id: proposalId } },
            body: { lines: lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, unit: l.unit })) },
          }),
        toProposal,
      ),
    confirmProposal: (proposalId) =>
      call(
        () => client.POST('/api/consumption/proposals/{id}/confirm', { params: { path: { id: proposalId } } }),
        (confirmation) => toProposal(confirmation.proposal ?? {}),
      ),
    rejectProposal: (proposalId) =>
      call(
        () => client.POST('/api/consumption/proposals/{id}/reject', { params: { path: { id: proposalId } } }),
        toProposal,
      ),
    getRecipes: () =>
      call(
        () => client.GET('/api/recipes'),
        (recipes) => recipes.map(toRecipe),
      ),
    getRecipe: (recipeId) => call(() => client.GET('/api/recipes/{id}', { params: { path: { id: recipeId } } }), toRecipe),
    createRecipe: (request) => call(() => client.POST('/api/recipes', { body: fromRecipe(request) }), toRecipe),
    replaceRecipe: (recipeId, request) =>
      call(() => client.PUT('/api/recipes/{id}', { params: { path: { id: recipeId } }, body: fromRecipe(request) }), toRecipe),
    deleteRecipe: (recipeId) => callEmpty(() => client.DELETE('/api/recipes/{id}', { params: { path: { id: recipeId } } })),
    proposeRecipe: (recipeId, servings) =>
      call(
        () => client.POST('/api/recipes/{id}/propose', { params: { path: { id: recipeId } }, body: { servings } }),
        toProposal,
      ),
    getSales: () =>
      call(
        () => client.GET('/api/sales'),
        (sales) => sales.map(toSale),
      ),
    createSale: ({ items, recordShort }, idempotencyKey) =>
      call(
        () =>
          client.POST('/api/sales', {
            params: { header: { 'Idempotency-Key': idempotencyKey } },
            body: { items: items.map(({ itemId, quantity, unit }) => ({ itemId, quantity, unit })), ...(recordShort && { recordShort }) },
          }),
        toSale,
      ),
    undoSale: (saleId) => call(() => client.POST('/api/sales/{id}/undo', { params: { path: { id: saleId } } }), toSale),
    getBatches: () =>
      call(
        () => client.GET('/api/batches'),
        (batches) => batches.map(toBatch),
      ),
    createBatch: ({ recipeId, good, failed, expiresOn, lines }, idempotencyKey) =>
      call(
        () =>
          client.POST('/api/batches', {
            params: { header: { 'Idempotency-Key': idempotencyKey } },
            body: {
              ...{ recipeId, good, failed },
              ...(expiresOn !== null && { expiresOn }),
              ...(lines !== null && { lines: lines.map(({ itemId, quantity, unit }) => ({ itemId, quantity, unit })) }),
            },
          }),
        toBatch,
      ),
    undoBatch: (batchId) => call(() => client.POST('/api/batches/{id}/undo', { params: { path: { id: batchId } } }), toBatch),
    getReorderSuggestions: () =>
      call(
        () => client.GET('/api/reorder/suggestions'),
        (suggestions) => suggestions.map(toSuggestion),
      ),
    acceptReorderSuggestion: (suggestionId) =>
      call(
        () => client.POST('/api/reorder/suggestions/{id}/accept', { params: { path: { id: suggestionId } } }),
        toSuggestion,
      ),
    dismissReorderSuggestion: (suggestionId) =>
      call(
        () => client.POST('/api/reorder/suggestions/{id}/dismiss', { params: { path: { id: suggestionId } } }),
        toSuggestion,
      ),
    updateReorderSettings: (itemId, { threshold, mode }) => changeItem(itemId, () => ({ reorderThreshold: threshold, reorderMode: mode })),
    getBasketEnabled: () =>
      call(
        () => client.GET('/api/insights/settings'),
        ({ enabled }) => enabled === true,
      ),
    setBasketEnabled: (enabled) => callEmpty(() => client.PUT('/api/insights/settings', { body: { enabled } })),
    getBasket: (weeks) => inOwnZone((zone) => call(() => client.GET('/api/insights/basket', { params: { query: { weeks, ...zone } } }), toBasket)),
    setFoodGroup: (name, group) => callEmpty(() => client.PUT('/api/insights/groups', { body: { groups: [{ name, group }] } })),
    insights: (create) => create({ ...calls, client, changeItem }),
    findReceipts: () => call(() => client.GET('/api/receipts', { params: { query: { pageSize: 1 } } }), () => undefined),
    getReceipt: (id) => call(() => client.GET('/api/receipts/{id}', { params: { path: { id } } }), toSavedReceipt),
    createReceipt: ({ lines, ...receipt }, idempotencyKey) =>
      call(
        () => client.POST('/api/receipts', { params: { header: { 'Idempotency-Key': idempotencyKey } }, body: { ...receipt, lines: [...lines] } }),
        toSavedReceipt,
      ),
    deleteReceipt: (id) => callEmpty(() => client.DELETE('/api/receipts/{id}', { params: { path: { id } } })),
  };
}
