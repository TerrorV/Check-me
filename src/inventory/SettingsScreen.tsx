import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { describeFailure, type InventoryApi } from './client';
import { parseBaseUrl, type InventorySettings } from './settings';

interface SettingsScreenProps {
  readonly settings: InventorySettings | null;
  /** Stores the settings; false when the browser refused to. */
  readonly onSave: (settings: InventorySettings) => boolean;
  readonly onForget: () => void;
  readonly apiFor: (settings: InventorySettings) => InventoryApi;
}

type Check = { readonly kind: 'checking' } | { readonly kind: 'ok' } | { readonly kind: 'failed'; readonly message: string };

/** Address and API key of InventoryService, kept in this browser only. Saving checks the connection. */
export function SettingsScreen({ settings, onSave, onForget, apiFor }: SettingsScreenProps) {
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState(settings?.apiKey ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const url = parseBaseUrl(baseUrl);
    const key = apiKey.trim();
    setUrlError(url === null ? 'Use an address such as http://server:5190, without a path.' : null);
    setKeyError(key === '' ? 'Enter the API key.' : null);
    if (url === null || key === '') {
      return;
    }
    const next = { baseUrl: url, apiKey: key };
    setBaseUrl(url);
    setApiKey(key);
    if (!onSave(next)) {
      setCheck({ kind: 'failed', message: 'This browser did not let the page store the settings.' });
      return;
    }
    setCheck({ kind: 'checking' });
    const result = await apiFor(next).getLocations();
    setCheck(result.ok ? { kind: 'ok' } : { kind: 'failed', message: describeFailure(result) });
  };

  const forget = (): void => {
    onForget();
    setBaseUrl('');
    setApiKey('');
    setCheck(null);
  };

  return (
    <Stack component="form" spacing={2} sx={{ p: 2 }} onSubmit={(e) => void submit(e)} noValidate aria-label="Inventory settings">
      <Typography variant="body2" color="text.secondary">
        The address and API key are kept in this browser only. InventoryService must allow this page&apos;s address
        ({window.location.origin}) in its CORS origins.
      </Typography>
      <TextField
        label="InventoryService address"
        placeholder="http://server:5190"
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
        label="API key"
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
        {settings !== null && <Button onClick={forget}>Forget</Button>}
        <Button type="submit" variant="contained" disabled={check?.kind === 'checking'}>
          Save
        </Button>
      </Stack>
      {check?.kind === 'checking' && <Alert severity="info">Saved. Checking the connection…</Alert>}
      {check?.kind === 'ok' && <Alert severity="success">Saved. Connected to InventoryService.</Alert>}
      {check?.kind === 'failed' && <Alert severity="error">{check.message}</Alert>}
    </Stack>
  );
}
