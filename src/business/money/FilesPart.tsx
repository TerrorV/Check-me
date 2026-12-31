import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DownloadRounded from '@mui/icons-material/DownloadRounded';
import type { InventoryApi } from '../../inventory/client';
import { describeFailure, type Problem } from '../../inventory/failures';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { periodAfter } from '../../inventory/trends';
import { useTexts } from '../../i18n/context';
import { dayOf, toDate } from '../../receipts/day';
import { checkSpan, createFilesApi, fileKinds, fileName, type FileKind, type NumberFormat, type Span } from './filesClient';
import { useMoneyTexts } from './moneyTexts';
import { saveFile } from './saveFile';

const thisMonth = (today: string): Span => ({ from: periodAfter(today, 0, 'month'), to: today });

function lastMonth(today: string): Span {
  const last = toDate(periodAfter(today, 0, 'month'));
  last.setDate(0);
  return { from: periodAfter(today, -1, 'month'), to: dayOf(last) };
}

/** Files to take away, for a spreadsheet or for whoever does the books. */
export function FilesPart({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const t = useMoneyTexts();
  const files = useMemo(() => api.insights(createFilesApi), [api]);
  const [span, setSpan] = useState<Span>(() => thisMonth(dayOf(new Date())));
  /** Null: as the language writes them, until somebody chooses. */
  const [chosen, setChosen] = useState<NumberFormat | null>(null);
  const [busy, setBusy] = useState<FileKind | null>(null);
  const [result, setResult] = useState<{ readonly saved: string } | { readonly problem: Problem } | null>(null);
  const format = chosen ?? (texts.decimalSign === ',' ? 'comma' : 'point');
  const wrong = checkSpan(span);
  const isWrong = Object.keys(wrong).length > 0;

  const change = (next: Partial<Span>): void => {
    setSpan({ ...span, ...next });
    setResult(null);
  };
  const get = async (kind: FileKind): Promise<void> => {
    setBusy(kind);
    setResult(null);
    const file = await files.getFile(kind, span, format);
    setBusy(null);
    if (file.ok) {
      const name = fileName(kind, span, dayOf(new Date()));
      saveFile(file.value, name);
      setResult({ saved: name });
    } else {
      setResult({ problem: describeFailure(file, texts) });
    }
  };
  const day = (which: keyof Span) => {
    const problem = wrong[which];
    return (
      <TextField
        size="small"
        type="date"
        label={t(`money.files.${which}`)}
        value={span[which]}
        onChange={(e) => change({ [which]: e.target.value })}
        error={problem !== undefined}
        helperText={problem === undefined ? undefined : t(`money.files.${problem}`)}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '9999-12-31' } }}
        sx={{ flex: '1 1 150px' }}
      />
    );
  };

  return (
    <Stack spacing={2}>
      <Typography>{t('money.files.text')}</Typography>
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1.5, maxWidth: 560 }}>
        {day('from')}
        {day('to')}
      </Stack>
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button variant="outlined" size="small" onClick={() => change(thisMonth(dayOf(new Date())))}>
          {t('money.files.thisMonth')}
        </Button>
        <Button variant="outlined" size="small" onClick={() => change(lastMonth(dayOf(new Date())))}>
          {t('money.files.lastMonth')}
        </Button>
      </Stack>
      <TextField select size="small" label={t('money.files.format')} value={format} onChange={(e) => setChosen(e.target.value as NumberFormat)} sx={{ maxWidth: 560, '& .MuiSelect-select.MuiSelect-select': { whiteSpace: 'normal' } }}>
        {(['point', 'comma'] as const).map((one) => (
          <MenuItem key={one} value={one} sx={{ whiteSpace: 'normal' }}>
            {t(`money.files.format.${one}`)}
          </MenuItem>
        ))}
      </TextField>
      {result !== null &&
        ('saved' in result ? (
          <Alert severity="success" role="status" sx={{ overflowWrap: 'anywhere' }}>
            {t('money.files.done', { name: result.saved })}
          </Alert>
        ) : (
          <ProblemAlert problem={result.problem} />
        ))}
      <List disablePadding>
        {fileKinds.map((kind) => {
          const name = t(`money.files.${kind}`);
          return (
            <ListItem key={kind} disableGutters divider sx={{ gap: 1.5, flexWrap: 'wrap' }}>
              <ListItemText primary={name} secondary={t(`money.files.${kind}.what`)} sx={{ flex: '1 1 200px' }} />
              <Button
                variant="outlined"
                startIcon={<DownloadRounded />}
                aria-label={t('money.files.getThis', { name })}
                disabled={busy !== null || (kind !== 'stock' && isWrong)}
                loading={busy === kind}
                loadingPosition="start"
                onClick={() => void get(kind)}
              >
                {t('money.files.get')}
              </Button>
            </ListItem>
          );
        })}
      </List>
    </Stack>
  );
}
