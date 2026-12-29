import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Role } from '../account/api';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryResult, RecognitionAdmin, RecognitionSettings, RecognitionUsage } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { describeAdminFailure, isAdminKeyRefused } from './failures';
import { MemberStatus, OwnerSettings } from './HouseholdRecognition';
import { isSecret } from './secret';
import { SecretField } from './SecretField';
import { SettingsView } from './SettingsView';
import { watchAdmin } from './watchAdmin';

interface Opened {
  /** Holds the admin key, in memory only, until the screen is left. */
  readonly admin: RecognitionAdmin;
  readonly settings: RecognitionSettings;
  readonly usage: InventoryResult<RecognitionUsage>;
}

/** Asks for the admin key each time it opens, then shows the settings of the installation. */
function AdminKeySettings({ api }: { readonly api: InventoryApi }) {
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
    const admin = watchAdmin(api.recognitionAdmin(key), isAdminKeyRefused, () => {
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

  return <SettingsView {...opened} problem={problem} busy={busy} onRefresh={() => read(opened.admin)} />;
}

interface RecognitionSettingsScreenProps {
  readonly api: InventoryApi;
  /** With accounts: what whoever is signed in is in the household whose inventory this is. */
  readonly role?: Role;
}

/**
 * Settings and usage of photo recognition (PLAN.md D19): the engines and their keys, the engine for each kind of photo, the
 * monthly limits. Without accounts they are those of the installation, behind its admin key. With accounts each household has
 * its own, or uses what the installation includes (D25): its owners manage that, its members see whether it works.
 */
export function RecognitionSettingsScreen({ api, role }: RecognitionSettingsScreenProps) {
  return role === undefined ? <AdminKeySettings api={api} /> : role === 'owner' ? <OwnerSettings api={api} /> : <MemberStatus api={api} />;
}
