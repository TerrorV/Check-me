import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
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
import { describeFailure, type Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { describeAdminFailure, isOwnerOnly } from './failures';
import { SettingsView } from './SettingsView';
import { watchAdmin } from './watchAdmin';

function Loading() {
  const { t } = useTexts();
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
      <CircularProgress aria-label={t('recognition.settings.loading')} />
    </Box>
  );
}

function Failed({ problem, busy, onAgain }: { readonly problem: Problem; readonly busy: boolean; readonly onAgain: () => void }) {
  const { t } = useTexts();
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <ProblemAlert problem={problem} />
      <div>
        <Button variant="outlined" disabled={busy} onClick={onAgain}>
          {t('inventory.tryAgain')}
        </Button>
      </div>
    </Stack>
  );
}

interface Opened {
  readonly settings: RecognitionSettings;
  readonly usage: InventoryResult<RecognitionUsage>;
}

type Answers = readonly [InventoryResult<RecognitionSettings>, InventoryResult<RecognitionUsage>];

function readBoth(admin: RecognitionAdmin): Promise<Answers> {
  return Promise.all([admin.getSettings(), admin.getUsage()]);
}

/** For an owner: the household's own key, models, limits and usage. No admin key: the gateway says who is asking. */
export function OwnerSettings({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failure, setFailure] = useState<InventoryFailure | null>(null);
  const [busy, setBusy] = useState(true);
  const admin = useMemo(
    () =>
      // Someone who is no longer an owner must not go on seeing the key's end and the cost.
      watchAdmin(api.recognitionAdmin(null), isOwnerOnly, (refused) => {
        setOpened(null);
        setFailure(refused);
      }),
    [api],
  );

  /** Shows what was read; true when that are the settings. */
  const show = useCallback(([settings, usage]: Answers): boolean => {
    setBusy(false);
    if (!settings.ok) {
      setFailure(settings);
      return false;
    }
    if (!usage.ok && isOwnerOnly(usage)) {
      return false;
    }
    setOpened({ settings: settings.value, usage });
    setFailure(null);
    return true;
  }, []);

  useEffect(() => {
    void readBoth(admin).then(show);
  }, [admin, show]);

  const refresh = async (): Promise<boolean> => {
    setBusy(true);
    return show(await readBoth(admin));
  };

  const problem = failure === null ? null : describeAdminFailure(failure, texts);
  if (opened === null) {
    return problem === null ? <Loading /> : <Failed problem={problem} busy={busy} onAgain={() => void refresh()} />;
  }
  return <SettingsView {...opened} admin={admin} problem={problem} busy={busy} onRefresh={refresh} ofHousehold />;
}

/** For a member: whether photo recognition works, and nothing of the key or the cost; those are not even asked for. */
export function MemberStatus({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [works, setWorks] = useState<InventoryResult<boolean> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void api.getCapabilities().then((result) => {
      if (live) {
        setWorks(result.ok ? { ok: true, value: result.value.recognition } : result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const again = (): void => {
    setWorks(null);
    setAttempt((n) => n + 1);
  };

  if (works === null) {
    return <Loading />;
  }
  if (!works.ok) {
    return <Failed problem={describeFailure(works, texts)} busy={false} onAgain={again} />;
  }
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Alert severity={works.value ? 'success' : 'info'}>{t(works.value ? 'recognition.household.works' : 'recognition.household.off')}</Alert>
      <Typography variant="body2" color="textSecondary">
        {t('recognition.household.forOwners')}
      </Typography>
      <div>
        <Button onClick={again}>{t('inventory.refresh')}</Button>
      </div>
    </Stack>
  );
}
