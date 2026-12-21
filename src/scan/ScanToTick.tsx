import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import type { InventoryApi } from '../inventory/client';
import { sameName } from '../store/applyOp';
import { useListStore, useOpenList } from '../store/StoreContext';
import type { Amount, Item } from '../store/types';
import { sameBarcode } from './barcode';
import { recallBarcode, rememberBarcode } from './knownBarcodes';
import { inventoryName, resolveBarcode, type Resolution } from './resolveBarcode';
import { ScannerDialog } from './ScannerDialog';
import { UnknownBarcodeDialog } from './UnknownBarcodeDialog';

type Question = Extract<Resolution, { kind: 'ask' }> & { readonly barcode: string };

/** An item ticked off since the scanner was opened. */
interface Scanned {
  readonly key: number;
  readonly name: string;
  readonly undo: () => Promise<void>;
}

interface ScanToTickProps {
  /** InventoryService, when the inventory section is configured. */
  readonly inventory: InventoryApi | null;
  readonly onClose: () => void;
}

/** The scanner on the open list (PLAN.md D13): a scanned product is ticked off; an unknown barcode is linked to an item once. */
export function ScanToTick({ inventory, onClose }: ScanToTickProps) {
  const store = useListStore();
  const items = useOpenList()?.items ?? [];
  const [lookingUp, setLookingUp] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [scanned, setScanned] = useState<readonly Scanned[]>([]);
  const busy = useRef(false);
  const nextKey = useRef(0);
  const closed = useRef(false);
  /** Item id per barcode whose automatic tick was undone: the next scan asks instead of repeating the mistake. */
  const undone = useRef(new Map<string, string>());

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const currentItems = (): readonly Item[] => store.getList()?.items ?? [];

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
    if (link) {
      // Before the tick: whoever reads the purchase from the change feed then sees the barcode on it.
      await store.setBarcode(item.id, barcode);
    }
    await store.setState(item.id, 'done');
    addLine(item.name, async () => {
      rememberBarcode(barcode, remembered);
      if (!picked) {
        undone.current.set(barcode, item.id);
      }
      await store.setState(item.id, 'outstanding');
      if (link) {
        await store.setBarcode(item.id, item.barcode ?? null);
      }
    });
  };

  const addBought = async (barcode: string, name: string, amount: Amount | undefined): Promise<void> => {
    const remembered = recallBarcode(barcode);
    // An add with the name of an item that is on the list, ticked off or not, goes into that item (api-v2.md rule 4).
    const before = currentItems().find((item) => sameName(item.name, name));
    rememberBarcode(barcode, before?.name ?? name);
    const { itemId } = await store.add(name, amount, barcode);
    await store.setState(itemId, 'done');
    addLine(before?.name ?? name, async () => {
      rememberBarcode(barcode, remembered);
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

  const lookup =
    inventory === null
      ? null
      : async (barcode: string): Promise<string | null> => {
          if (!navigator.onLine) {
            return null;
          }
          setLookingUp(true);
          return inventoryName(inventory, barcode);
        };

  const detected = async (barcode: string): Promise<void> => {
    if (busy.current || question !== null) {
      return;
    }
    busy.current = true;
    try {
      const resolution = await resolveBarcode(barcode, currentItems, lookup);
      if (closed.current) {
        return;
      }
      if (resolution.kind === 'ask') {
        setQuestion({ ...resolution, barcode });
      } else if (undone.current.get(barcode) === resolution.item.id) {
        setQuestion({ kind: 'ask', candidates: [resolution.item], knownName: null, barcode });
      } else {
        await tick(barcode, resolution.item, false);
      }
    } finally {
      busy.current = false;
      setLookingUp(false);
    }
  };

  const answer = async (act: () => Promise<void>, barcode: string, chosenId?: string): Promise<void> => {
    setQuestion(null);
    await settleUndone(barcode, chosenId);
    await act();
  };

  const reasonFor = ({ barcode, candidates, knownName }: Question): string => {
    if (candidates.length > 1) {
      return 'More than one item has this barcode.';
    }
    if (candidates.length === 1) {
      return `The tick of “${candidates[0].name}” was undone.`;
    }
    const got = items.find(
      (item) =>
        item.state === 'done' &&
        ((item.barcode !== undefined && sameBarcode(item.barcode, barcode)) ||
          (knownName !== null && sameName(item.name, knownName))),
    );
    if (got !== undefined) {
      return `“${got.name}” is already ticked off.`;
    }
    return knownName === null ? 'This product is new here.' : `“${knownName}” is not on the list.`;
  };

  /** The items to get, the candidates first. */
  const choices = ({ candidates }: Question): readonly Item[] => {
    const outstanding = items.filter((item) => item.state === 'outstanding');
    const likely = (item: Item): boolean => candidates.some((candidate) => candidate.id === item.id);
    return [...outstanding.filter(likely), ...outstanding.filter((item) => !likely(item))];
  };

  return (
    <>
      <ScannerDialog
        onDetected={(barcode) => void detected(barcode)}
        onClose={onClose}
        paused={lookingUp || question !== null}
      >
        <Box aria-live="polite">
          {lookingUp && (
            <Typography variant="body2" color="text.secondary">
              Looking the product up…
            </Typography>
          )}
          {scanned.length > 0 && (
            <List dense aria-label="Ticked off" sx={{ maxHeight: '20vh', overflowY: 'auto' }}>
              {scanned.map((line) => (
                <ListItem
                  key={line.key}
                  secondaryAction={
                    <Button size="small" aria-label={`Undo ${line.name}`} onClick={() => void line.undo()}>
                      Undo
                    </Button>
                  }
                >
                  <ListItemText primary={`Ticked off ${line.name}`} />
                </ListItem>
              ))}
            </List>
          )}
        </Box>
      </ScannerDialog>
      {question !== null && (
        <UnknownBarcodeDialog
          barcode={question.barcode}
          reason={reasonFor(question)}
          items={choices(question)}
          knownName={question.knownName}
          onPick={(item) => void answer(() => tick(question.barcode, item, true), question.barcode, item.id)}
          onAddBought={(name, amount) => void answer(() => addBought(question.barcode, name, amount), question.barcode)}
          onSkip={() => setQuestion(null)}
        />
      )}
    </>
  );
}
