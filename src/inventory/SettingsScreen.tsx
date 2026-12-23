import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure } from './client';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { parseBaseUrl, type InventorySettings } from './settings';

interface SettingsScreenProps {
  readonly settings: InventorySettings | null;
  /** Stores the settings; false when the browser refused to. */
  readonly onSave: (settings: InventorySettings) => boolean;
  readonly onForget: () => void;
  readonly apiFor: (settings: InventorySettings) => InventoryApi;
}

type Check =
  | { readonly kind: 'checking' }
  | { readonly kind: 'ok' }
  | { readonly kind: 'notStored' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure };

const exampleAddress = 'http://server:5190';

/** Address and API key of InventoryService, kept in this browser only. Saving checks the connection. */
export function SettingsScreen({ settings, onSave, onForget, apiFor }: SettingsScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState(settings?.apiKey ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const url = parseBaseUrl(baseUrl);
    const key = apiKey.trim();
    setUrlError(url === null ? t('inventory.settings.addressWrong', { example: exampleAddress }) : null);
    setKeyError(key === '' ? t('inventory.settings.keyMissing') : null);
    if (url === null || key === '') {
      return;
    }
    const next = { baseUrl: url, apiKey: key };
    setBaseUrl(url);
    setApiKey(key);
    if (!onSave(next)) {
      setCheck({ kind: 'notStored' });
      return;
    }
    setCheck({ kind: 'checking' });
    const result = await apiFor(next).getLocations();
    setCheck(result.ok ? { kind: 'ok' } : { kind: 'failed', failure: result });
  };

  const forget = (): void => {
    onForget();
    setBaseUrl('');
    setApiKey('');
    setCheck(null);
  };

  return (
    <Stack component="form" spacing={2} sx={{ p: 2 }} onSubmit={(e) => void submit(e)} noValidate aria-label={t('inventory.settings.title')}>
      <Typography variant="body2" color="text.secondary">
        {t('inventory.settings.intro', { origin: window.location.origin })}
      </Typography>
      <TextField
        label={t('inventory.settings.address')}
        placeholder={exampleAddress}
        autoComplete="url"
        value={baseUrl}
        onChange={(e) => {
          setBaseUrl(e.target.value);
          setUrlError(null);
        }}
        error={urlError !== null}
        helperText={urlError ?? ' '}
        slotProps={{ htmlInput: { inputMode: 'url', spellCheck: false } }}
      />
      <TextField
        label={t('inventory.settings.key')}
        type="password"
        autoComplete="off"
        value={apiKey}
        onChange={(e) => {
          setApiKey(e.target.value);
          setKeyError(null);
        }}
        error={keyError !== null}
        helperText={keyError ?? ' '}
        slotProps={{ htmlInput: { spellCheck: false } }}
      />
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
        {settings !== null && <Button onClick={forget}>{t('inventory.settings.forget')}</Button>}
        <Button type="submit" variant="contained" disabled={check?.kind === 'checking'}>
          {t('edit.save')}
        </Button>
      </Stack>
      {check?.kind === 'checking' && <Alert severity="info">{t('inventory.settings.checking')}</Alert>}
      {check?.kind === 'ok' && <Alert severity="success">{t('inventory.settings.connected')}</Alert>}
      {check?.kind === 'notStored' && <Alert severity="error">{t('inventory.settings.notStored')}</Alert>}
      {check?.kind === 'failed' && <ProblemAlert problem={describeFailure(check.failure, texts)} />}
    </Stack>
  );
}
