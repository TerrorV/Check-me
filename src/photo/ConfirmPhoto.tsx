import { useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckBoxOutlineBlankRounded from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckBoxRounded from '@mui/icons-material/CheckBoxRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import type { MatchAnswer } from '../inventory/client';
import { AmountFields } from '../screens/AmountFields';
import { formatAmount, parseAmount } from '../screens/amount';
import { sameName } from '../store/applyOp';
import { maxNameLength, type Item } from '../store/types';
import {
  answerLine,
  canApply,
  checkLines,
  decidedMatches,
  doneItemNamed,
  startAmount,
  type LineErrors,
  type PhotoLine,
  type ReadyLine,
} from './photoLines';

/** "Milk · 2 l", as the photo shows it. */
function seenText({ seen }: PhotoLine, texts: Texts): string {
  const amount = seen.quantity === null ? null : formatAmount({ quantity: seen.quantity, unit: seen.unit ?? undefined }, texts);
  return amount === null ? seen.name : `${seen.name} · ${amount}`;
}

function Notes({ id, notes }: { readonly id: string; readonly notes: readonly string[] }) {
  return (
    <Box id={id} component="span">
      {notes.map((note) => (
        <Box key={note} component="span" sx={{ display: 'block' }}>
          {note}
        </Box>
      ))}
    </Box>
  );
}

const rememberedId = 'photo-remembered';

interface QuestionProps {
  readonly line: PhotoLine;
  readonly items: readonly Item[];
  readonly onAnswer: (yes: boolean) => void;
}

/** "Is “Pampers гащи” your “памперси”?" */
function Question({ line, items, onAnswer }: QuestionProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const target = items.find((item) => item.id === line.itemId);
  const possible = canApply(line, items);
  const seen = seenText(line, texts);
  const notes = [
    ...(seen === line.seen.name ? [] : [t('recognition.seen', { seen })]),
    ...(line.barcode === null ? [] : [t('inventory.barcode', { barcode: line.barcode })]),
    ...(possible ? [] : [t(target === undefined ? 'recognition.notOnList' : 'recognition.tickedMeanwhile')]),
  ];
  return (
    <Box
      component="li"
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 1, px: { xs: 1, sm: 2 }, py: 0.5 }}
    >
      <ListItemText
        primary={t('recognition.question', { seen: line.seen.name, name: target?.name ?? line.name })}
        secondary={<Notes id={`${id}-notes`} notes={notes} />}
        sx={{ flex: '1 1 200px' }}
        slotProps={{ primary: { id, sx: { overflowWrap: 'anywhere' } } }}
      />
      <Stack direction="row" spacing={1} role="group" aria-labelledby={id} aria-describedby={`${id}-notes ${rememberedId}`} data-question>
        <Button variant="outlined" disabled={!possible} onClick={() => onAnswer(true)}>
          {t('recognition.yes')}
        </Button>
        <Button variant="outlined" onClick={() => onAnswer(false)}>
          {t('recognition.no')}
        </Button>
      </Stack>
    </Box>
  );
}

interface LineProps {
  readonly line: PhotoLine;
  readonly items: readonly Item[];
  readonly editing: boolean;
  readonly errors: LineErrors;
  readonly onChange: (change: Partial<PhotoLine>) => void;
  readonly onEdit: () => void;
}

function Line({ line, items, editing, errors, onChange, onEdit }: LineProps) {
  const texts = useTexts();
  const { t } = texts;
  const notesId = useId();
  const target = items.find((item) => item.id === line.itemId);
  const possible = canApply(line, items);
  const name = target?.name ?? line.name;
  const amount = parseAmount(line.quantity, line.unit);
  const amountText = amount.ok && amount.amount !== null ? formatAmount(amount.amount, texts) : null;
  const shown = amountText === null ? name : `${name} · ${amountText}`;
  const notes = [
    ...(sameName(shown, seenText(line, texts)) ? [] : [t('recognition.seen', { seen: seenText(line, texts) })]),
    ...(line.barcode === null ? [] : [t('inventory.barcode', { barcode: line.barcode })]),
    ...(line.unsure ? [t('recognition.unsure')] : []),
    ...(possible ? [] : [t(target === undefined ? 'recognition.notOnList' : 'recognition.tickedMeanwhile')]),
    ...(line.itemId === null && doneItemNamed(line.name, items) !== undefined
      ? [t('recognition.alreadyDone')]
      : []),
  ];
  const nameError =
    errors.name === undefined ? undefined : errors.name === 'missing' ? t('common.nameMissing') : t('recognition.twice', { name });
  const checked = possible && line.selected;
  const outstanding = items.filter((item) => item.state === 'outstanding');

  return (
    <Box component="li" data-line={line.key}>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <IconButton
          role="checkbox"
          aria-checked={checked}
          aria-label={shown}
          aria-describedby={notesId}
          disabled={!possible}
          onClick={() => onChange({ selected: !line.selected })}
          sx={{ p: 1.5 }}
        >
          {checked ? <CheckBoxRounded color="primary" /> : <CheckBoxOutlineBlankRounded />}
        </IconButton>
        {/* The name is what is tapped when it is the wrong one. */}
        <ListItemButton
          aria-label={t('list.edit', { name: shown })}
          aria-expanded={possible && editing}
          disabled={!possible}
          onClick={onEdit}
          sx={{ pl: 0.5, pr: 1 }}
        >
          <ListItemText
            primary={shown}
            secondary={<Notes id={notesId} notes={notes} />}
            slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
          />
          {possible && <ExpandMoreRounded color="action" sx={{ transform: editing ? 'rotate(180deg)' : 'none' }} />}
        </ListItemButton>
      </Box>
      {possible && editing && (
        <Stack role="group" aria-label={t('recognition.change', { name })} spacing={1.5} sx={{ pl: { xs: 2, sm: 7 }, pr: 2, py: 1 }}>
          <TextField
            select
            fullWidth
            size="small"
            label={t('inventory.item')}
            value={line.itemId ?? ''}
            onChange={(e) => {
              const item = outstanding.find((x) => x.id === e.target.value);
              onChange({ itemId: item?.id ?? null, unsure: false, ...startAmount(line.seen, item, texts) });
            }}
            error={line.itemId !== null && nameError !== undefined}
            helperText={line.itemId === null ? undefined : nameError}
            slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          >
            <option value="">{t('recognition.addInstead')}</option>
            {outstanding.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </TextField>
          {line.itemId === null && (
            <TextField
              fullWidth
              size="small"
              label={t('common.name')}
              autoComplete="off"
              value={line.name}
              onChange={(e) => onChange({ name: e.target.value })}
              error={nameError !== undefined}
              helperText={nameError}
              slotProps={{ htmlInput: { maxLength: maxNameLength } }}
            />
          )}
          <AmountFields
            quantity={line.quantity}
            unit={line.unit}
            error={errors.amount ?? null}
            onQuantityChange={(quantity) => onChange({ quantity })}
            onUnitChange={(unit) => onChange({ unit })}
          />
          {line.barcode !== null && (
            <Box>
              <Chip
                size="small"
                label={t('inventory.barcode', { barcode: line.barcode })}
                onDelete={() => onChange({ barcode: null })}
                // Wraps instead of being cut off.
                sx={{ height: 'auto', minHeight: 24, '& .MuiChip-label': { whiteSpace: 'normal' } }}
              />
            </Box>
          )}
        </Stack>
      )}
    </Box>
  );
}

interface ConfirmPhotoProps {
  readonly initialLines: readonly PhotoLine[];
  /** The list's items now: an item can be ticked off elsewhere while the sheet is open. */
  readonly items: readonly Item[];
  /** `answers`: what the user said about the matches. */
  readonly onConfirm: (lines: readonly ReadyLine[], answers: readonly MatchAnswer[]) => void;
  readonly onCancel: () => void;
}

const noErrors: ReadonlyMap<number, LineErrors> = new Map();

/** What the photo shows, questions first; the user answers, corrects and unticks lines, and only then is anything applied. */
export function ConfirmPhoto({ initialLines, items, onConfirm, onCancel }: ConfirmPhotoProps) {
  const texts = useTexts();
  const { t } = texts;
  const sheet = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState(initialLines);
  const [editing, setEditing] = useState<ReadonlySet<number>>(new Set());
  const [errors, setErrors] = useState(noErrors);
  const count = lines.filter((line) => line.selected && canApply(line, items)).length;

  const change = (key: number, changes: Partial<PhotoLine>): void => {
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...changes } : line)));
    setErrors(noErrors);
  };

  const answer = (key: number, yes: boolean): void => {
    flushSync(() => {
      setLines((now) => answerLine(now, key, yes, items, texts));
      setErrors(noErrors);
    });
    // The buttons are gone: on to the next question, or to what the answer made of this one.
    const next = ['[data-question] button:enabled', `[data-line="${key}"] [role="checkbox"]`, '[role="checkbox"]']
      .map((selector) => sheet.current?.querySelector<HTMLElement>(selector))
      .find((found) => found !== null && found !== undefined);
    next?.focus({ preventScroll: true });
  };

  const toggleEditing = (key: number): void => {
    setEditing((now) => new Set(now.has(key) ? [...now].filter((x) => x !== key) : [...now, key]));
  };

  const confirm = (): void => {
    const checked = checkLines(lines, items);
    if ('ready' in checked) {
      onConfirm(checked.ready, decidedMatches(initialLines, lines, items));
      return;
    }
    setErrors(checked.errors);
    setEditing((now) => new Set([...now, ...checked.errors.keys()]));
  };

  const group = (id: string, title: string, members: readonly PhotoLine[], note?: ReactNode) =>
    members.length > 0 && (
      <Box component="section">
        <Typography id={id} variant="subtitle2" component="h3">
          {title}
        </Typography>
        {note}
        <List disablePadding aria-labelledby={id}>
          {members.map((line) =>
            line.asks ? (
              <Question key={line.key} line={line} items={items} onAnswer={(yes) => answer(line.key, yes)} />
            ) : (
              <Line
                key={line.key}
                line={line}
                items={items}
                editing={editing.has(line.key)}
                errors={errors.get(line.key) ?? {}}
                onChange={(changes) => change(line.key, changes)}
                onEdit={() => toggleEditing(line.key)}
              />
            ),
          )}
        </List>
      </Box>
    );

  return (
    <>
      <DialogContent sx={{ px: { xs: 1, sm: 3 } }}>
        <Stack ref={sheet} spacing={2}>
          {group(
            'photo-ask',
            t('recognition.ask'),
            lines.filter((line) => line.asks),
            <Typography id={rememberedId} variant="body2" color="text.secondary">
              {t('recognition.remembered')}
            </Typography>,
          )}
          {group('photo-tick', t('recognition.tick'), lines.filter((line) => !line.asks && line.itemId !== null))}
          {group('photo-add', t('recognition.add'), lines.filter((line) => !line.asks && line.itemId === null))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button variant="contained" disabled={count === 0} onClick={confirm}>
          {t('recognition.confirm', { count })}
        </Button>
      </DialogActions>
    </>
  );
}
