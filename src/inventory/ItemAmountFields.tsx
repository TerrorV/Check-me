import type { FocusEvent, ReactNode } from 'react';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { normalizeName, sameName } from '../store/applyOp';
import { maxNameLength } from '../store/types';
import type { StockItem } from './client';
import { pickedName, unitsOf, type AmountDraft, type AmountProblems, type PickedItem } from './recipeDraft';
import { unitText } from './stockFormat';

const filterItems = createFilterOptions<PickedItem>();

interface ItemAmountFieldsProps {
  readonly value: AmountDraft;
  readonly items: readonly StockItem[];
  readonly problems?: AmountProblems;
  readonly itemLabel: string;
  readonly itemHelp?: string;
  readonly quantityLabel: string;
  /** Offered as a new item before anything is typed, unless there is one with this name. */
  readonly suggestedName?: string;
  /** The unit to begin with for an item. */
  readonly firstUnit: (item: PickedItem) => string | null;
  readonly autoFocus?: boolean;
  readonly onChange: (value: AmountDraft) => void;
  /** The item field was left: what is typed there counts from now on. */
  readonly onLeave: () => void;
  /** Beside the item, such as the button that removes the line. */
  readonly action?: ReactNode;
}

/** An item, picked from the inventory or named here to be added to it, and how much of it, in a unit it allows. */
export function ItemAmountFields({
  value,
  items,
  problems = {},
  itemLabel,
  itemHelp,
  quantityLabel,
  suggestedName = '',
  firstUnit,
  autoFocus,
  onChange,
  onLeave,
  action,
}: ItemAmountFieldsProps) {
  const texts = useTexts();
  const { t } = texts;
  const { item, typed, quantity, unit } = value;
  const allowed: readonly string[] = unitsOf(item, items);
  // What an earlier recipe says stays to be seen, also when the item does not take it any more.
  const choices = unit === null || allowed.includes(unit) ? allowed : [...allowed, unit];
  const isNew = item !== null && typeof item === 'object';

  const labelOf = (option: PickedItem): string => pickedName(option, items) ?? t('inventory.itemNumber', { id: String(option) });

  const pick = (next: PickedItem | null): void =>
    onChange({ ...value, typed: '', item: next, unit: next === null ? null : firstUnit(next) });
  const leave = ({ relatedTarget: to }: FocusEvent): void => {
    if (to?.matches('button:active')) {
      // More fields may appear now; a button that is being pressed must not move away before it is let go.
      to.addEventListener('click', onLeave, { once: true });
    } else {
      onLeave();
    }
  };

  const options: PickedItem[] = [...items].sort((a, b) => a.name.localeCompare(b.name)).map((x) => x.id);
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <Autocomplete<PickedItem>
          fullWidth
          autoHighlight
          options={options}
          value={item}
          onChange={(_, next) => pick(next)}
          inputValue={typed !== '' || item === null ? typed : labelOf(item)}
          onInputChange={(_, text, reason) => {
            if (reason === 'input') {
              onChange({ ...value, typed: text });
            } else if (reason === 'selectOption' || reason === 'clear') {
              onChange({ ...value, typed: '' }); // also when the item stays the same, which `onChange` does not say
            }
          }}
          onBlur={leave}
          isOptionEqualToValue={(option, chosen) => option === chosen}
          getOptionLabel={labelOf}
          getOptionKey={(option) => (typeof option === 'number' ? option : 'new')}
          filterOptions={(all, state) => {
            const name = normalizeName(state.inputValue === '' ? suggestedName : state.inputValue);
            const isKnown = name === '' || items.some((x) => sameName(x.name, name));
            return [...filterItems(all, state), ...(isKnown ? [] : [{ newName: name }])];
          }}
          renderOption={({ key, ...props }, option) => (
            <Box component="li" key={key} {...props} sx={{ overflowWrap: 'anywhere' }}>
              {typeof option === 'number' ? pickedName(option, items) : t('inventory.recipes.newItem', { name: option.newName })}
            </Box>
          )}
          renderInput={(params) => (
            <TextField
              {...params}
              size="small"
              label={itemLabel}
              autoFocus={autoFocus}
              error={problems.item !== undefined}
              helperText={problems.item ?? (isNew ? t('inventory.recipes.isNew', { save: t('edit.save') }) : itemHelp)}
              slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, maxLength: maxNameLength } }}
            />
          )}
        />
        {action}
      </Stack>
      {item !== null && (
        <Stack direction="row" sx={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
          <TextField
            size="small"
            label={quantityLabel}
            autoComplete="off"
            value={quantity}
            onChange={(e) => onChange({ ...value, quantity: e.target.value })}
            error={problems.quantity !== undefined}
            helperText={problems.quantity}
            sx={{ width: '8rem' }}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
          />
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label={t('amount.unit')}
            data-wrong={problems.unit !== undefined || undefined}
            value={unit}
            onChange={(_, next: string | null) => {
              if (next !== null) {
                onChange({ ...value, unit: next });
              }
            }}
          >
            {choices.map((u) => (
              <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
                {unitText(u, 2, texts)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
      )}
      {problems.unit !== undefined && (
        <Typography variant="body2" color="error" role="alert">
          {problems.unit}
        </Typography>
      )}
    </Stack>
  );
}
