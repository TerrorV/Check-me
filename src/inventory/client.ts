// Typed InventoryService client (PLAN.md D11: the client talks to InventoryService directly with its API key).
// Types come from src/inventory/schema.ts, generated from api/inventory-swagger.json (a copy of
// InventoryService.Client/swagger.json in the InventoryService repo) by `npm run gen:inventory-api`.
import createClient from 'openapi-fetch';
import { units, type Unit } from '../store/types';
import type { components, paths } from './schema';
import type { InventorySettings } from './settings';

type Schemas = components['schemas'];
export type AssignIntakeRequest = Schemas['AssignIntakeRequest'];
export type IntakeStatus = Schemas['IntakeStatus'];
export type MovementReason = Schemas['MovementReason'];
export type ConsumptionKind = Schemas['ConsumptionKind'];
export type ConsumptionStatus = Schemas['ConsumptionStatus'];

/** Body of a stock movement (POST /api/Items/{id}/movements). `quantity` is signed: + intake, - consumption and sale. */
export interface MovementRequest {
  readonly quantity: number;
  readonly unit: Unit;
  readonly reason: MovementReason;
  readonly note?: string;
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
  readonly note: string | null;
  readonly createdAt: string;
  /** The item's amount after this movement, in its base unit. */
  readonly amountAfter: number;
}

/** A purchase read from the shopping list, waiting to be put away. */
export interface IntakeEntry {
  readonly id: number;
  readonly name: string;
  readonly quantity: number | null;
  readonly unit: string | null;
  readonly createdAt: string;
  /** Item whose name matches (trimmed, case-insensitive); a suggestion only, never assigned by itself. */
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

/** A named recipe: its lines make `servings` servings. */
export interface Recipe {
  readonly id: number;
  readonly name: string;
  readonly servings: number;
  readonly lines: readonly ProposalLine[];
}

/** One short line of a 409 insufficient-stock on confirm: stock on hand and what the line takes, in `baseUnit`. */
export interface Shortfall {
  readonly lineId: number;
  readonly itemId: number;
  readonly baseUnit: string;
  readonly available: number;
  readonly required: number;
}

export interface StockLocation {
  readonly id: number;
  readonly name: string;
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
  readonly locations: readonly StockLocation[];
}

/** A call that did not succeed. `status` 0 means no response (offline, wrong address, CORS). */
export interface InventoryFailure {
  readonly ok: false;
  readonly status: number;
  readonly title?: string;
  readonly detail?: string;
  /** 422: the units the item accepts. */
  readonly allowedUnits?: readonly Unit[];
  /** 409: the entry's status on the server. */
  readonly entryStatus?: IntakeStatus;
  /** 409 of a movement: `insufficient-stock` or `idempotency-key-conflict`. */
  readonly code?: string;
  /** 409 insufficient-stock: stock on hand and what the movement takes, in `baseUnit`. */
  readonly available?: number;
  readonly required?: number;
  readonly baseUnit?: Unit;
  /** 409 of a proposal: its status on the server. */
  readonly proposalStatus?: ConsumptionStatus;
  /** 409 insufficient-stock of a proposal: every short line. */
  readonly shortfalls?: readonly Shortfall[];
  /** 422: the unit that was refused. */
  readonly unit?: string;
}

export type InventoryResult<T> = { readonly ok: true; readonly value: T } | InventoryFailure;

export interface InventoryApi {
  getPendingIntake(): Promise<InventoryResult<IntakeEntry[]>>;
  getItems(): Promise<InventoryResult<StockItem[]>>;
  getLocations(): Promise<InventoryResult<StockLocation[]>>;
  assignIntake(entryId: number, request: AssignIntakeRequest): Promise<InventoryResult<{ readonly itemId: number }>>;
  dismissIntake(entryId: number): Promise<InventoryResult<void>>;
  /** The item's movements, oldest first. */
  getMovements(itemId: number): Promise<InventoryResult<StockMovement[]>>;
  /** Sending the same key and body again writes nothing and answers the first result. */
  recordMovement(itemId: number, request: MovementRequest, idempotencyKey: string): Promise<InventoryResult<StockMovement>>;
  /** Proposals with this status, oldest first. */
  getProposals(status: ConsumptionStatus): Promise<InventoryResult<ConsumptionProposal[]>>;
  /** Replaces every line of a proposed proposal. */
  replaceProposalLines(proposalId: number, lines: readonly ConsumptionLine[]): Promise<InventoryResult<ConsumptionProposal>>;
  /** Writes one movement per line, all or none; confirming again writes nothing. */
  confirmProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>>;
  rejectProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>>;
  /** Every recipe, by name. */
  getRecipes(): Promise<InventoryResult<Recipe[]>>;
  /** A new proposal of kind recipe, the recipe's lines scaled to `servings`. */
  proposeRecipe(recipeId: number, servings: number): Promise<InventoryResult<ConsumptionProposal>>;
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

export function toStockItem(item: Schemas['Item']): StockItem {
  const baseUnit = isUnit(item.baseUnit) ? item.baseUnit : 'pcs';
  const allowed = knownUnits(item.allowedUnits);
  return {
    id: item.id ?? 0,
    name: item.name ?? '',
    baseUnit,
    amount: item.amount ?? 0,
    defaultConsumptionUnit: isUnit(item.defaultConsumptionUnit) ? item.defaultConsumptionUnit : null,
    allowedUnits: allowed.length > 0 ? allowed : [baseUnit],
    locations: (item.locations ?? []).map(toLocation),
  };
}

function toIntakeEntry(entry: Schemas['IntakeEntry']): IntakeEntry {
  return {
    id: entry.id ?? 0,
    name: entry.name ?? '',
    quantity: entry.quantity ?? null,
    unit: entry.unit ?? null,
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
    note: text(movement.note) ?? null,
    createdAt: movement.createdAt ?? '',
    amountAfter: movement.amountAfter ?? 0,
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

function toRecipe(recipe: Schemas['Recipe']): Recipe {
  return {
    id: recipe.id ?? 0,
    name: recipe.name ?? '',
    servings: recipe.servings ?? 1,
    lines: (recipe.lines ?? []).map(toLine),
  };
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
  if (lineId === undefined || itemId === undefined || available === undefined || required === undefined) {
    return undefined;
  }
  return { lineId, itemId, available, required, baseUnit: typeof row.baseUnit === 'string' ? row.baseUnit : '' };
}

const consumptionStatuses: readonly ConsumptionStatus[] = ['proposed', 'confirmed', 'rejected'];

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Reads a ProblemDetails body (with the 409 and 422 extensions) into a failure. */
export function failureFrom(status: number, body: unknown): InventoryFailure {
  const problem = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const allowed = Array.isArray(problem.allowedUnits) ? knownUnits(problem.allowedUnits as unknown[] as string[]) : undefined;
  const entryStatus = problem.entryStatus;
  const available = number(problem.available);
  const required = number(problem.required);
  const proposalStatus = consumptionStatuses.find((s) => s === problem.proposalStatus);
  const shortfalls = Array.isArray(problem.shortfalls)
    ? problem.shortfalls.map(toShortfall).filter((s): s is Shortfall => s !== undefined)
    : undefined;
  return {
    ok: false,
    status,
    ...(text(problem.title) !== undefined && { title: text(problem.title) }),
    ...(text(problem.detail) !== undefined && { detail: text(problem.detail) }),
    ...(allowed !== undefined && { allowedUnits: allowed }),
    ...((entryStatus === 'pending' || entryStatus === 'assigned' || entryStatus === 'dismissed') && { entryStatus }),
    ...(text(problem.code) !== undefined && { code: text(problem.code) }),
    ...(available !== undefined && { available }),
    ...(required !== undefined && { required }),
    ...(isUnit(problem.baseUnit) && { baseUnit: problem.baseUnit }),
    ...(proposalStatus !== undefined && { proposalStatus }),
    ...(shortfalls !== undefined && shortfalls.length > 0 && { shortfalls }),
    ...(text(problem.unit) !== undefined && { unit: text(problem.unit) }),
  };
}

async function call<T, R>(
  request: () => Promise<{ data?: T; error?: unknown; response: Response }>,
  map: (data: T) => R,
): Promise<InventoryResult<R>> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await request();
  } catch {
    return { ok: false, status: 0 };
  }
  if (result.response.ok && result.data !== undefined) {
    return { ok: true, value: map(result.data) };
  }
  return failureFrom(result.response.status, result.error);
}

/** The server's address without trailing slashes. */
export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * @param settings Address and API key from the settings screen (kept in this browser only).
 * @param fetchImpl Injected in tests; defaults to the browser's fetch.
 */
export function createInventoryApi(
  settings: InventorySettings,
  fetchImpl: (input: Request) => Promise<Response> = (input) => fetch(input),
): InventoryApi {
  const client = createClient<paths>({
    baseUrl: normalizeBaseUrl(settings.baseUrl),
    headers: { 'X-Api-Key': settings.apiKey },
    fetch: fetchImpl,
  });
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
            },
          }),
        toMovement,
      ),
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
    proposeRecipe: (recipeId, servings) =>
      call(
        () => client.POST('/api/recipes/{id}/propose', { params: { path: { id: recipeId } }, body: { servings } }),
        toProposal,
      ),
  };
}

/** One sentence for the user about a failed call. */
export function describeFailure(failure: InventoryFailure): string {
  if (failure.status === 0) {
    return 'Could not reach InventoryService. Check the address, and that it allows this page (CORS).';
  }
  if (failure.status === 401) {
    return 'InventoryService refused the API key. Check the settings.';
  }
  return failure.detail ?? failure.title ?? `InventoryService answered ${failure.status}.`;
}
