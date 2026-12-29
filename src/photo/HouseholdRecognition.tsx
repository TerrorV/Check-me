import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Capabilities, InventoryApi, InventoryFailure, InventoryResult, RecognitionSettings, RecognitionUsage } from '../inventory/client';
import { describeFailure, type Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { describeAdminFailure, isOwnerOnly } from './failures';
import { HouseholdSettings, type HouseholdSettingsData } from './HouseholdSettings';
import { Lines } from './Lines';
import { describeLeft, describeNoneLeft } from './status';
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

type Answers = readonly [InventoryResult<RecognitionSettings>, InventoryResult<RecognitionUsage>, InventoryResult<Capabilities>];

/** For an owner: what the household uses, and its own key, models, limits and usage. No admin key: the gateway says who is asking. */
export function OwnerSettings({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const [opened, setOpened] = useState<HouseholdSettingsData | null>(null);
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

  const readAll = useCallback(
    (): Promise<Answers> => Promise.all([admin.getSettings(), admin.getUsage(), api.getCapabilities()]),
    [admin, api],
  );

  /** Shows what was read; true when that are the settings. */
  const show = useCallback(([settings, usage, capabilities]: Answers): boolean => {
    setBusy(false);
    if (!settings.ok) {
      setFailure(settings);
      return false;
    }
    if (!usage.ok && isOwnerOnly(usage)) {
      return false;
    }
    setOpened({ settings: settings.value, usage, capabilities });
    setFailure(null);
    return true;
  }, []);

  useEffect(() => {
    void readAll().then(show);
  }, [readAll, show]);

  const refresh = async (): Promise<boolean> => {
    setBusy(true);
    return show(await readAll());
  };

  const problem = failure === null ? null : describeAdminFailure(failure, texts);
  if (opened === null) {
    return problem === null ? <Loading /> : <Failed problem={problem} busy={busy} onAgain={() => void refresh()} />;
  }
  return <HouseholdSettings {...opened} admin={admin} problem={problem} busy={busy} onRefresh={refresh} />;
}

/** For a member: whether photo recognition works and how many included photos are left. The key and the cost are not even asked for. */
export function MemberStatus({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [answer, setAnswer] = useState<InventoryResult<Capabilities> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void api.getCapabilities().then((result) => {
      if (live) {
        setAnswer(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const again = (): void => {
    setAnswer(null);
    setAttempt((n) => n + 1);
  };

  if (answer === null) {
    return <Loading />;
  }
  if (!answer.ok) {
    return <Failed problem={describeFailure(answer, texts)} busy={false} onAgain={again} />;
  }
  const { recognition: works, allowance } = answer.value;
  const left = describeLeft(answer.value, texts);
  const lines = works
    ? [t('recognition.household.works'), ...(left === null ? [] : [left])]
    : allowance === null
      ? [t('recognition.household.off')]
      : describeNoneLeft(allowance, false, texts);
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Alert severity={works ? 'success' : 'info'}>
        <Lines lines={lines} />
      </Alert>
      <Typography variant="body2" color="textSecondary">
        {t('recognition.household.forOwners')}
      </Typography>
      <Typography variant="body2" color="textSecondary">
        {t('recognition.privacy')}
      </Typography>
      <div>
        <Button onClick={again}>{t('inventory.refresh')}</Button>
      </div>
    </Stack>
  );
}
