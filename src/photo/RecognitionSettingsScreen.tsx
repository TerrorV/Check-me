import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type {
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  RecognitionAdmin,
  RecognitionSettings,
  RecognitionUsage,
} from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { ChoicesForm } from './ChoicesForm';
import { EngineCard } from './EngineCard';
import { describeAdminFailure, isAdminKeyRefused } from './failures';
import { isSecret } from './secret';
import { SecretField } from './SecretField';
import { UsageView } from './UsageView';

/** The calls with one admin key; any answer that the key is not accepted (any more) goes to `onRefused` too. */
function watch(admin: RecognitionAdmin, onRefused: (failure: InventoryFailure) => void): RecognitionAdmin {
  const seen = async <T,>(request: Promise<InventoryResult<T>>): Promise<InventoryResult<T>> => {
    const result = await request;
    if (!result.ok && isAdminKeyRefused(result)) {
      onRefused(result);
    }
    return result;
  };
  return {
    getSettings: () => seen(admin.getSettings()),
    saveChoices: (choices) => seen(admin.saveChoices(choices)),
    setKey: (engine, key) => seen(admin.setKey(engine, key)),
    removeKey: (engine) => seen(admin.removeKey(engine)),
    test: (engine) => seen(admin.test(engine)),
    getUsage: () => seen(admin.getUsage()),
  };
}

interface Opened {
  /** Holds the admin key, in memory only, until the screen is left. */
  readonly admin: RecognitionAdmin;
  readonly settings: RecognitionSettings;
  readonly usage: InventoryResult<RecognitionUsage>;
}

/**
 * Settings and usage of photo recognition (PLAN.md D19): the engines and their keys, the engine for each kind of photo, the
 * monthly limits. Asks for the admin key each time it opens.
 */
export function RecognitionSettingsScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [opened, setOpened] = useState<Opened | null>(null);
  const [adminKey, setAdminKey] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async (admin: RecognitionAdmin): Promise<boolean> => {
    setBusy(true);
    const [settings, usage] = await Promise.all([admin.getSettings(), admin.getUsage()]);
    setBusy(false);
    if (settings.ok) {
      setOpened({ admin, settings: settings.value, usage });
      setProblem(null);
    } else if (!isAdminKeyRefused(settings)) {
      setProblem(describeAdminFailure(settings, texts));
    }
    return settings.ok;
  };

  const open = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const key = adminKey.trim();
    if (!isSecret(key)) {
      setKeyError(t(key === '' ? 'recognition.settings.adminMissing' : 'recognition.settings.adminRefused'));
      return;
    }
    setProblem(null);
    const admin = watch(api.recognitionAdmin(key), () => {
      setOpened(null);
      setProblem(null);
      setKeyError(t('recognition.settings.adminRefused'));
    });
    if (await read(admin)) {
      setAdminKey('');
    }
  };

  if (opened === null) {
    return (
      <Stack component="form" noValidate spacing={2} sx={{ p: 2 }} onSubmit={(e) => void open(e)} aria-label={t('recognition.settings.title')}>
        <Typography variant="body2" color="textSecondary">
          {t('recognition.settings.adminIntro')}
        </Typography>
        <SecretField
          label={t('recognition.settings.adminKey')}
          help={t('recognition.settings.adminHelp')}
          value={adminKey}
          error={keyError}
          disabled={busy}
          onChange={(value) => {
            setAdminKey(value);
            setKeyError(null);
          }}
        />
        {problem !== null && <ProblemAlert problem={problem} />}
        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button type="submit" variant="contained" disabled={busy}>
            {t('recognition.settings.continue')}
          </Button>
        </Stack>
      </Stack>
    );
  }

  const { admin, settings, usage } = opened;
  const refresh = (): Promise<boolean> => read(admin);
  return (
    <Stack spacing={4} sx={{ p: 2 }}>
      {problem !== null && (
        <Stack spacing={1}>
          <ProblemAlert problem={{ ...problem, text: `${problem.text} ${t('recognition.settings.failure.stale')}` }} />
          <div>
            <Button variant="outlined" disabled={busy} onClick={() => void refresh()}>
              {t('inventory.tryAgain')}
            </Button>
          </div>
        </Stack>
      )}
      <section aria-labelledby="recognition-about">
        <Typography id="recognition-about" variant="h6" component="h2">
          {t('recognition.settings.about')}
        </Typography>
        <Stack component="ul" spacing={1} sx={{ m: 0, pl: 2.5 }}>
          {(['aboutBill', 'aboutLimit', 'aboutPhotos', 'aboutLogin'] as const).map((about) => (
            <Typography key={about} component="li" variant="body2">
              {t(`recognition.settings.${about}`)}
            </Typography>
          ))}
        </Stack>
      </section>
      <Stack component="section" spacing={1.5} aria-labelledby="recognition-engines">
        <Typography id="recognition-engines" variant="h6" component="h2">
          {t('recognition.settings.engines')}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t(settings.engines.length === 0 ? 'recognition.settings.noEngines' : 'recognition.settings.test.hint')}
        </Typography>
        {settings.engines.map((engine) => (
          <EngineCard key={engine.name} engine={engine} admin={admin} onChanged={refresh} />
        ))}
      </Stack>
      <ChoicesForm settings={settings} currency={usage.ok ? usage.value.currency : ''} admin={admin} onSaved={refresh} />
      <Stack component="section" spacing={1} aria-labelledby="recognition-usage">
        <Typography id="recognition-usage" variant="h6" component="h2">
          {usage.ok
            ? t('recognition.settings.usage', { month: texts.formatMonth(usage.value.month) })
            : t('recognition.settings.usageOnly')}
        </Typography>
        {usage.ok ? <UsageView usage={usage.value} settings={settings} /> : <ProblemAlert problem={describeAdminFailure(usage, texts)} />}
        <div>
          <Button disabled={busy} onClick={() => void refresh()}>
            {t('inventory.refresh')}
          </Button>
        </div>
      </Stack>
    </Stack>
  );
}
