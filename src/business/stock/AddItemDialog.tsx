import { useState } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import type { InventoryApi, StockItem } from '../../inventory/client';
import { describeFailure, type Problem } from '../../inventory/failures';
import { FormDialog } from '../../inventory/FormDialog';
import { unitText } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import type { Unit } from '../../store/types';
import { useStockTexts } from './stockTexts';

const units: readonly Unit[] = ['pcs', 'g', 'kg', 'ml', 'l'];

interface AddItemDialogProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  readonly onAdded: (item: StockItem) => void;
  readonly onClose: () => void;
}

/** A new product or material: its name and what it is counted in. The rest is said where it opens then. */
export function AddItemDialog({ api, items, onAdded, onClose }: AddItemDialogProps) {
  const texts = useTexts();
  const t = useStockTexts();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<Unit>('pcs');
  const [problem, setProblem] = useState<string | null>(null);
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    const wanted = name.trim();
    const isThere = items.some((item) => item.name.trim().toLocaleLowerCase() === wanted.toLocaleLowerCase());
    if (wanted === '' || isThere) {
      setProblem(isThere ? t('stock.add.taken') : texts.t('common.nameMissing'));
      setRefusals((n) => n + 1);
      return;
    }
    setFailure(null);
    setBusy(true);
    const result = await api.createItem(wanted, unit);
    setBusy(false);
    if (result.ok) {
      close(() => onAdded(result.value));
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  return (
    <FormDialog {...{ busy, failure, refusals, onClose }} title={t('stock.add')} unsaved={name.trim() === '' ? null : t('stock.add.unsaved')} onSave={(close) => void save(close)}>
      <Stack spacing={3} sx={{ pt: 1 }}>
        <TextField
          autoFocus
          label={texts.t('common.name')}
          autoComplete="off"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
          error={problem !== null}
          helperText={problem}
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
        <ToggleButtonGroup exclusive color="primary" value={unit} aria-label={t('stock.add.unit')} onChange={(_, value: Unit | null) => setUnit(value ?? unit)}>
          {units.map((one) => (
            <ToggleButton key={one} value={one} sx={{ textTransform: 'none' }}>
              {unitText(one, 2, texts)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
    </FormDialog>
  );
}
