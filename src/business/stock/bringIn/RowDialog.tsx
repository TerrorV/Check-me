import { useState } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { FormDialog } from '../../../inventory/FormDialog';
import { unitText } from '../../../inventory/stockFormat';
import { useTexts } from '../../../i18n/context';
import { useStockTexts } from '../stockTexts';
import type { CheckedRow, RowProblem } from './checked';
import { fields, readRow, type Field, type RowText } from './columns';
import { readUnit, type DecimalSign } from './numbers';
import { problemText } from './problemText';

interface RowDialogProps {
  readonly row: CheckedRow;
  readonly decimal: DecimalSign;
  readonly onSaved: (text: RowText) => void;
  readonly onLeaveOut: () => void;
  readonly onClose: () => void;
}

const units = ['pcs', 'g', 'kg', 'ml', 'l'] as const;

/** One row, to be put right here instead of in the file. */
export function RowDialog({ row: { draft, problems: found }, decimal, onSaved, onLeaveOut, onClose }: RowDialogProps) {
  const texts = useTexts();
  const t = useStockTexts();
  const [text, setText] = useState<RowText>(draft.text);
  /** Of what was typed; what is typed again has none until it is checked. */
  const [problems, setProblems] = useState<readonly RowProblem[]>(found);
  const [refusals, setRefusals] = useState(0);
  const isChanged = fields.some((field) => text[field] !== draft.text[field]);

  const save = (close: (saved: () => void) => void): void => {
    const trimmed = Object.fromEntries(fields.map((field) => [field, text[field].trim()])) as Record<Field, string>;
    const wrong: readonly RowProblem[] = [...(trimmed.name === '' ? [{ field: 'name', reason: 'missing' } as const] : []), ...readRow({ ...draft, text: trimmed }, decimal).problems];
    if (wrong.length > 0) {
      setProblems(wrong);
      setRefusals((n) => n + 1);
      return;
    }
    close(() => onSaved(trimmed));
  };
  const edit = (field: Field, value: string): void => {
    setText({ ...text, [field]: value });
    setProblems(problems.filter((problem) => problem.field !== field));
  };

  return (
    <FormDialog
      busy={false}
      failure={null}
      {...{ refusals, onClose }}
      title={t('stock.in.row', { number: draft.line })}
      unsaved={isChanged ? t('stock.in.rowUnsaved') : null}
      onSave={save}
      action={(close) => (
        <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={() => close(onLeaveOut)}>
          {t('stock.in.leaveOut')}
        </Button>
      )}
    >
      <Stack spacing={2.5} sx={{ pt: 1 }}>
        {fields.map((field, i) => {
          const problem = problems.find((x) => x.field === field);
          const common = {
            label: t(`stock.field.${field}`),
            error: problem !== undefined,
            helperText: problem === undefined ? undefined : problemText(problem, text, texts, t),
            autoFocus: field === (problems[0]?.field ?? fields[0]) || (problems.length === 0 && i === 0),
          };
          return field === 'unit' ? (
            <TextField key={field} select {...common} value={readUnit(text.unit) ?? text.unit} onChange={(e) => edit(field, e.target.value)}>
              <MenuItem value="">{t('stock.in.noUnit')}</MenuItem>
              {text.unit !== '' && readUnit(text.unit) === null && <MenuItem value={text.unit}>{text.unit}</MenuItem>}
              {units.map((unit) => (
                <MenuItem key={unit} value={unit}>
                  {unitText(unit, 2, texts)}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <TextField
              key={field}
              {...common}
              autoComplete="off"
              value={text[field]}
              onChange={(e) => edit(field, e.target.value)}
              slotProps={{ htmlInput: field === 'name' || field === 'place' ? {} : { inputMode: 'decimal' } }}
            />
          );
        })}
      </Stack>
    </FormDialog>
  );
}
