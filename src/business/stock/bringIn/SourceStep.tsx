import { useId, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import UploadFileRounded from '@mui/icons-material/UploadFileRounded';
import { useStockTexts } from '../stockTexts';
import { fromFile, fromText, type FileProblem, type Sheet } from './sheet';

/** Where the rows come from: a file, or cells that were copied. */
export function SourceStep({ onSheet }: { readonly onSheet: (sheet: Sheet) => void }) {
  const t = useStockTexts();
  const input = useRef<HTMLInputElement>(null);
  const [pasted, setPasted] = useState('');
  const [problem, setProblem] = useState<FileProblem | 'empty' | null>(null);
  const id = useId();

  const open = (sheet: Sheet | FileProblem): void => {
    if (typeof sheet === 'string') {
      setProblem(sheet);
    } else if (sheet.lines.length === 0) {
      setProblem('empty');
    } else {
      onSheet(sheet);
    }
  };

  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Typography>{t('stock.in.text')}</Typography>
      <Typography color="text.secondary">{t('stock.in.what')}</Typography>
      {problem !== null && <Alert severity="error">{t(`stock.in.problem.${problem}`)}</Alert>}
      <Button variant="contained" startIcon={<UploadFileRounded />} aria-describedby={id} onClick={() => input.current?.click()}>
        {t('stock.in.file')}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values"
        aria-label={t('stock.in.file')}
        hidden
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = ''; // the same file again, once it is put right
          if (file !== undefined) {
            setProblem(null);
            void fromFile(file).then(open);
          }
        }}
      />
      <Typography id={id} variant="body2" color="text.secondary">
        {t('stock.in.fileHelp')}
      </Typography>
      <TextField
        fullWidth
        multiline
        minRows={4}
        maxRows={12}
        label={t('stock.in.paste')}
        helperText={t('stock.in.pasteHelp')}
        value={pasted}
        onChange={(e) => {
          setPasted(e.target.value);
          setProblem(null);
        }}
        slotProps={{ htmlInput: { spellCheck: false } }}
      />
      <Button variant="outlined" disabled={pasted.trim() === ''} onClick={() => open(fromText(pasted))}>
        {t('stock.in.usePasted')}
      </Button>
    </Stack>
  );
}
