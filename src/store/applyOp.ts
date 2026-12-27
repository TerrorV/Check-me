import { maxNameLength, type Amount, type Item, type Op, type OpResult } from './types';

/** List state including removed item IDs, which never come back (api-v2.md rule 6). */
export interface ListState {
  readonly id: string;
  readonly version: number;
  readonly items: readonly Item[];
  readonly removedIds: ReadonlySet<string>;
}

export function emptyListState(id: string): ListState {
  return { id, version: 0, items: [], removedIds: new Set() };
}

export function normalizeName(name: string): string {
  return name.trim();
}

/** Op/item fields for an amount: none for no amount, `unit` only when there is one. */
export function amountFields(amount: Amount | null | undefined): { quantity?: number; unit?: Amount['unit'] } {
  if (amount === null || amount === undefined) {
    return {};
  }
  return amount.unit === undefined ? { quantity: amount.quantity } : { quantity: amount.quantity, unit: amount.unit };
}

/** The item with `amount` in place of its own (absent fields are left out, as the API does). */
function withAmount(item: Item, amount: Amount | undefined): Item {
  const rest: { -readonly [K in keyof Item]: Item[K] } = { ...item };
  delete rest.quantity;
  delete rest.unit;
  return { ...rest, ...amountFields(amount) };
}

function amountOf(source: { readonly quantity?: number; readonly unit?: Amount['unit'] }): Amount | undefined {
  return source.quantity === undefined ? undefined : { quantity: source.quantity, unit: source.unit };
}

/** Equal for names that count as the same (see `sameName`). */
export function nameKey(name: string): string {
  return normalizeName(name).toLowerCase();
}

/** The rule by which two items of a list have the same name (api-v2.md rule 4). */
export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b);
}

/**
 * Applies one op the way the server does (api-v2.md rules 3-7), so the screen shows
 * what the server will end up with. Pure: returns the new state and the op's result.
 */
export function applyOp(list: ListState, op: Op, now: string): { list: ListState; result: OpResult } {
  const result = (status: OpResult['status'], itemId = op.itemId, reason?: OpResult['reason']): OpResult =>
    reason === undefined ? { opId: op.opId, status, itemId } : { opId: op.opId, status, itemId, reason };
  const bump = (items: readonly Item[]): ListState => ({ ...list, version: list.version + 1, items });
  const replace = (item: Item): readonly Item[] => list.items.map((x) => (x.id === item.id ? item : x));

  if (op.type === 'add') {
    const name = normalizeName(op.name);
    if (name.length === 0 || name.length > maxNameLength) {
      return { list, result: result('rejected', op.itemId, 'invalid_name') };
    }
    if (list.removedIds.has(op.itemId) || list.items.some((x) => x.id === op.itemId)) {
      return { list, result: result('duplicate') };
    }
    const amount = amountOf(op);
    const existing = list.items.find((x) => sameName(x.name, name));
    if (existing !== undefined) {
      // Rule 4: a done item comes back; a given amount replaces the item's own, and so does a given barcode.
      const newAmount = amount !== undefined && (existing.quantity !== amount.quantity || existing.unit !== amount.unit);
      const newBarcode = op.barcode !== undefined && existing.barcode !== op.barcode;
      if (existing.state === 'outstanding' && !newAmount && !newBarcode) {
        return { list, result: result('merged', existing.id) };
      }
      const merged: Item = {
        ...(newAmount ? withAmount(existing, amount) : existing),
        ...(newBarcode && { barcode: op.barcode }),
        state: 'outstanding',
        updatedAt: now,
      };
      return { list: bump(replace(merged)), result: result('merged', existing.id) };
    }
    const item: Item = {
      id: op.itemId,
      name,
      state: 'outstanding',
      ...amountFields(amount),
      ...(op.barcode !== undefined && { barcode: op.barcode }),
      updatedAt: now,
    };
    return { list: bump([...list.items, item]), result: result('applied') };
  }

  const item = list.items.find((x) => x.id === op.itemId);
  if (item === undefined) {
    return { list, result: result('rejected', op.itemId, 'not_found') };
  }

  switch (op.type) {
    case 'rename': {
      const name = normalizeName(op.name);
      if (name.length === 0 || name.length > maxNameLength) {
        return { list, result: result('rejected', op.itemId, 'invalid_name') };
      }
      if (name === item.name) {
        return { list, result: result('noop') };
      }
      if (list.items.some((x) => x.id !== item.id && sameName(x.name, name))) {
        return { list, result: result('rejected', op.itemId, 'name_taken') };
      }
      return { list: bump(replace({ ...item, name, updatedAt: now })), result: result('applied') };
    }
    case 'setState': {
      if (op.state === item.state) {
        return { list, result: result('noop') };
      }
      return { list: bump(replace({ ...item, state: op.state, updatedAt: now })), result: result('applied') };
    }
    case 'setQuantity': {
      if (op.quantity === item.quantity && op.unit === item.unit) {
        return { list, result: result('noop') };
      }
      return { list: bump(replace({ ...withAmount(item, amountOf(op)), updatedAt: now })), result: result('applied') };
    }
    case 'setBarcode': {
      if (op.barcode === item.barcode) {
        return { list, result: result('noop') };
      }
      const changed: { -readonly [K in keyof Item]: Item[K] } = { ...item, updatedAt: now };
      if (op.barcode === undefined) {
        delete changed.barcode;
      } else {
        changed.barcode = op.barcode;
      }
      return { list: bump(replace(changed)), result: result('applied') };
    }
    case 'setPicture': {
      if (op.picture === item.picture) {
        return { list, result: result('noop') };
      }
      const changed: { -readonly [K in keyof Item]: Item[K] } = { ...item, updatedAt: now };
      if (op.picture === undefined) {
        delete changed.picture;
      } else {
        changed.picture = op.picture;
      }
      return { list: bump(replace(changed)), result: result('applied') };
    }
    case 'remove': {
      const removedIds = new Set(list.removedIds).add(item.id);
      return {
        list: { ...bump(list.items.filter((x) => x.id !== item.id)), removedIds },
        result: result('applied'),
      };
    }
  }
}
