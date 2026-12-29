import { useCallback, useEffect, useRef, useState } from 'react';
import type { InventoryApi, Product } from '../inventory/client';
import { normalizeName, sameName } from '../store/applyOp';
import { useListStore } from '../store/StoreContext';
import type { Amount, Item } from '../store/types';
import { sameBarcode } from './barcode';
import { recallBarcode, rememberBarcode } from './knownBarcodes';
import { lookUpProduct } from './productLookup';
import { forgetTick, noteTick } from './recentTicks';
import { answerInTime, resolveBarcode, type Resolution } from './resolveBarcode';

/** A barcode that stands for no item to get, or for several. */
export type Unresolved = Extract<Resolution, { kind: 'ask' }> & {
  readonly barcode: string;
  /** InventoryService did not answer for it: no second wait for its product lookup. */
  readonly isUnreachable: boolean;
};

export type Question = Unresolved & {
  /** Found by the product lookup for a barcode nobody here knows; pre-fills the add form. */
  readonly product?: Product;
};

/** An item ticked off since the scanner was opened. */
export interface Scanned {
  readonly key: number;
  readonly name: string;
  readonly undo: () => Promise<void>;
}

export interface Ticking {
  readonly isLookingUp: boolean;
  /** Newest first. */
  readonly scanned: readonly Scanned[];
  /** Which item is it? For `BarcodeQuestion`. */
  readonly question: Question | null;
  /** A scanned barcode the user may be asked about, when they want that. */
  readonly note: Unresolved | null;
  /**
   * A barcode was scanned or typed: the item it stands for is ticked off.
   *
   * @param asksAtOnce For any other barcode: true asks which item it is, false leaves a note.
   */
  readonly detected: (barcode: string, asksAtOnce: boolean) => Promise<void>;
  /** Asks about the barcode of the note. */
  readonly openNote: () => Promise<void>;
  readonly dropNote: () => void;
  /** The user has picked the item. */
  readonly pick: (item: Item) => Promise<void>;
  /** It is a new item, bought already. */
  readonly addBought: (name: string, amount?: Amount) => Promise<void>;
  /** Leaves the barcode of the question alone. */
  readonly skip: () => void;
  /** Whatever is not ticked off yet does not count any more: a barcode that is being looked up, and the note. */
  readonly cancel: () => void;
}

/**
 * Ticks products off on the open list by their barcodes (PLAN.md D13); an unknown one is linked to an item once.
 *
 * @param inventory Gives InventoryService as it is now; null when there is no inventory.
 */
export function useTicking(inventory: () => InventoryApi | null): Ticking {
  const store = useListStore();
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [note, setNote] = useState<Unresolved | null>(null);
  const [scanned, setScanned] = useState<readonly Scanned[]>([]);
  const nextKey = useRef(0);
  /** The barcode being dealt with; null for none. What is not in here any more has been cancelled. */
  const current = useRef<object | null>(null);
  /** Whether InventoryService has the product lookup; null until it has said. */
  const productLookup = useRef<boolean | null>(null);
  /** Item id per barcode whose automatic tick was undone: the next scan asks instead of repeating the mistake. */
  const undone = useRef(new Map<string, string>());

  const cancel = useCallback((): void => {
    current.current = null;
    setIsLookingUp(false);
    setNote(null);
  }, []);
  useEffect(
    () => () => {
      current.current = null;
    },
    [],
  );

  const currentItems = (): readonly Item[] => store.getList()?.items ?? [];

  /** Does this unless another barcode is being dealt with. `isCurrent` gives false once it was cancelled. */
  const alone = async (act: (isCurrent: () => boolean) => Promise<void>): Promise<void> => {
    if (current.current !== null) {
      return;
    }
    const turn = {};
    const isCurrent = (): boolean => current.current === turn;
    current.current = turn;
    try {
      await act(isCurrent);
    } finally {
      if (isCurrent()) {
        current.current = null;
        setIsLookingUp(false);
      }
    }
  };

  const addLine = (name: string, undo: () => Promise<void>): void => {
    nextKey.current += 1;
    const key = nextKey.current;
    setScanned((lines) => [
      {
        key,
        name,
        undo: async () => {
          setScanned((now) => now.filter((line) => line.key !== key));
          await undo();
        },
      },
      ...lines,
    ]);
  };

  /** After an undone tick the user chose: when it is another item, the barcode was on the wrong one. */
  const settleUndone = async (barcode: string, chosenId: string | undefined): Promise<void> => {
    const wrong = currentItems().find((item) => item.id === undone.current.get(barcode));
    undone.current.delete(barcode);
    if (wrong?.barcode !== undefined && wrong.id !== chosenId && sameBarcode(wrong.barcode, barcode)) {
      await store.setBarcode(wrong.id, null);
    }
  };

  /** Ticks an outstanding item off. `picked`: the user chose it, so it takes this barcode even if it had another. */
  const tick = async (barcode: string, item: Item, picked: boolean): Promise<void> => {
    const remembered = recallBarcode(barcode);
    const link = item.barcode === undefined || (picked && !sameBarcode(item.barcode, barcode));
    rememberBarcode(barcode, item.name);
    noteTick(item.id, barcode);
    if (link) {
      // Before the tick: whoever reads the purchase from the change feed then sees the barcode on it.
      await store.setBarcode(item.id, barcode);
    }
    await store.setState(item.id, 'done');
    addLine(item.name, async () => {
      rememberBarcode(barcode, remembered);
      forgetTick(item.id);
      if (!picked) {
        undone.current.set(barcode, item.id);
      }
      await store.setState(item.id, 'outstanding');
      if (link) {
        await store.setBarcode(item.id, item.barcode ?? null);
      }
    });
  };

  const add = async (barcode: string, name: string, amount: Amount | undefined): Promise<void> => {
    const remembered = recallBarcode(barcode);
    // An add with the name of an item that is on the list, ticked off or not, goes into that item (api-v2.md rule 4).
    const before = currentItems().find((item) => sameName(item.name, name));
    rememberBarcode(barcode, before?.name ?? name);
    const { itemId } = await store.add(name, amount, barcode);
    noteTick(itemId, barcode);
    await store.setState(itemId, 'done');
    addLine(before?.name ?? name, async () => {
      rememberBarcode(barcode, remembered);
      forgetTick(itemId);
      if (before === undefined) {
        await store.remove(itemId);
        return;
      }
      await store.setState(itemId, before.state);
      await store.setBarcode(itemId, before.barcode ?? null);
      if (amount !== undefined) {
        await store.setQuantity(itemId, before.quantity === undefined ? null : { quantity: before.quantity, unit: before.unit });
      }
    });
  };

  /** What the barcode stands for. */
  const resolve = async (barcode: string, isCurrent: () => boolean): Promise<Extract<Resolution, { kind: 'match' }> | Unresolved> => {
    const api = inventory();
    let isUnreachable = false;
    const lookUp = async (code: string): Promise<string | null> => {
      if (api === null || !navigator.onLine || !isCurrent()) {
        return null;
      }
      setIsLookingUp(true);
      const result = await answerInTime(api.getItemByBarcode(code));
      isUnreachable = !result.ok && result.status === 0;
      const name = result.ok ? normalizeName(result.value.name) : '';
      return name === '' ? null : name;
    };
    const resolution = await resolveBarcode(barcode, currentItems, api === null ? null : lookUp);
    if (resolution.kind === 'ask') {
      return { ...resolution, barcode, isUnreachable };
    }
    return undone.current.get(barcode) === resolution.item.id
      ? { kind: 'ask', candidates: [resolution.item], knownName: null, barcode, isUnreachable }
      : resolution;
  };

  /** Asks about it, with what the product lookup says of one that neither the list, this device nor the inventory's items know. */
  const ask = async (unresolved: Unresolved, isCurrent: () => boolean): Promise<void> => {
    const { barcode, candidates, knownName, isUnreachable } = unresolved;
    const api = inventory();
    const isKnown =
      candidates.length > 0 ||
      knownName !== null ||
      currentItems().some((item) => item.barcode !== undefined && sameBarcode(item.barcode, barcode));
    let product: Product | null = null;
    if (api !== null && navigator.onLine && !isUnreachable && !isKnown) {
      setIsLookingUp(true);
      product = await lookUpProduct(api, barcode, productLookup);
    }
    if (isCurrent()) {
      setNote(null);
      setQuestion({ ...unresolved, ...(product !== null && { product }) });
    }
  };

  const answer = async (chosenId: string | undefined, act: (barcode: string) => Promise<void>): Promise<void> => {
    if (question !== null) {
      setQuestion(null);
      await settleUndone(question.barcode, chosenId);
      await act(question.barcode);
    }
  };

  return {
    isLookingUp,
    scanned,
    question,
    note,
    detected: async (barcode, asksAtOnce) => {
      if (question !== null) {
        return;
      }
      await alone(async (isCurrent) => {
        const found = await resolve(barcode, isCurrent);
        if (!isCurrent()) {
          return;
        }
        if (found.kind === 'match') {
          await tick(barcode, found.item, false);
        } else if (asksAtOnce) {
          await ask(found, isCurrent);
        } else {
          setNote(found);
        }
      });
    },
    openNote: async () => {
      if (note !== null) {
        current.current = null; // the tap counts for more than a barcode that has come into view meanwhile
        await alone((isCurrent) => ask(note, isCurrent));
      }
    },
    dropNote: () => setNote(null),
    pick: (item) => answer(item.id, (barcode) => tick(barcode, item, true)),
    addBought: (name, amount) => answer(undefined, (barcode) => add(barcode, name, amount)),
    skip: () => setQuestion(null),
    cancel,
  };
}
