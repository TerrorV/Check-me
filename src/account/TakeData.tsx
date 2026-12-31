import { useCallback, useEffect, useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DownloadRounded from '@mui/icons-material/DownloadRounded';
import FolderZipRounded from '@mui/icons-material/FolderZipRounded';
import { useSharedTexts } from '../i18n/context';
import { exportFileUrl, type AccountFailure, type AccountResult, type PartyExport } from './api';
import { formatFileSize } from './fileSize';
import { useHouseholdTexts } from './householdTexts';
import { MakeFileDialog } from './MakeFileDialog';
import type { PeopleSession } from './people';

const mostMs = 15_000;

/** How long until the server is asked again; null: only when the user comes back. `looks`: how often it was asked. */
function nextLook(file: PartyExport | null | undefined, unread: AccountFailure | null, looks: number): number | null {
  if (unread !== null) {
    return unread.status === 401 || unread.status === 403 ? null : Math.max(mostMs, unread.retryAfterMs ?? 0);
  }
  if (file?.status === 'running') {
    return Math.min(mostMs, 1_500 + looks * 500);
  }
  // Then the server has deleted it. Not at once on a device whose clock is wrong.
  return file?.status === 'ready' ? Math.max(60_000, Date.parse(file.expiresAt ?? '') - Date.now()) : null;
}

/** For owners, in both apps: everything the household or the business has as one file (accounts-v1.md, "Your data"). */
export function TakeData({ account, partyId }: { readonly account: PeopleSession; readonly partyId: string }) {
  const { language, formatDateTime } = useSharedTexts();
  const t = useHouseholdTexts();
  const id = useId();
  /** Undefined until the server has said whether there is one; null for none. */
  const [file, setFile] = useState<PartyExport | null | undefined>(undefined);
  /** Why the last look did not work. What was known stays on screen, and it is tried again. */
  const [unread, setUnread] = useState<AccountFailure | null>(null);
  const [looks, setLooks] = useState(0);
  const [making, setMaking] = useState(false);
  const look = useCallback(() => setLooks((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    const show = (result: AccountResult<PartyExport | null>): void => {
      if (live) {
        setUnread(result.ok ? null : result);
        if (result.ok) {
          setFile(result.value);
        }
      }
    };
    void account.findExport(partyId).then(show);
    return () => {
      live = false;
    };
  }, [account, partyId, looks]);

  useEffect(() => {
    const wait = nextLook(file, unread, looks);
    const timer = wait === null ? undefined : setTimeout(look, wait);
    return () => clearTimeout(timer);
  }, [file, unread, looks, look]);

  useEffect(() => {
    const onReturn = (): void => {
      if (document.visibilityState === 'visible') {
        look();
      }
    };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [look]);

  const isReady = file?.status === 'ready';
  return (
    <section aria-labelledby={`${id}-title`}>
      <Typography id={`${id}-title`} variant="subtitle1" component="h2">
        {t('household.data')}
      </Typography>
      <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
        <Typography variant="body2" color="text.secondary">
          {t('household.data.text')}
        </Typography>
        {file?.status === 'running' && (
          <Stack direction="row" spacing={2} role="status" sx={{ alignItems: 'center' }}>
            <CircularProgress size={24} aria-hidden />
            <Typography>{t('household.data.running')}</Typography>
          </Stack>
        )}
        {file?.status === 'failed' && <Alert severity="warning">{t('household.data.failed')}</Alert>}
        {isReady && (
          <>
            <Typography role="status">
              {t('household.data.ready', { size: formatFileSize(file.bytes ?? 0, language), date: formatDateTime(new Date(file.expiresAt ?? '')) })}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('household.data.careful')}
            </Typography>
            {/* The browser fetches it, however large it is. If it is gone by now, the next look says so. */}
            <Button component="a" variant="outlined" startIcon={<DownloadRounded />} href={exportFileUrl(partyId)} download onClick={look}>
              {t('household.data.download')}
            </Button>
          </>
        )}
        {file?.status !== 'running' && (
          <Button startIcon={<FolderZipRounded />} disabled={file === undefined && unread === null} onClick={() => setMaking(true)} sx={{ textTransform: 'none' }}>
            {t(isReady ? 'household.data.again' : 'household.data.make')}
          </Button>
        )}
      </Stack>
      {making && (
        <MakeFileDialog
          account={account}
          partyId={partyId}
          replaces={isReady}
          onStarted={(started) => {
            setMaking(false);
            setFile(started);
            look(); // an answer from before it began no longer counts
          }}
          onClose={() => setMaking(false)}
        />
      )}
    </section>
  );
}
