import { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ImageRounded from '@mui/icons-material/ImageRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import type { Household } from '../../account/api';
import { familyPath } from '../../apps';
import type { InventoryApi, InventoryFailure, RecognitionMode, StockItem } from '../../inventory/client';
import { describeFailure, isGone, type Problem } from '../../inventory/failures';
import { FormDialog } from '../../inventory/FormDialog';
import { createInsightsApi } from '../../inventory/insightsClient';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { checkReceipt, nothingWrong, toRequest, withChange, type ReceiptDraft, type ReceiptProblems } from '../../inventory/receiptDraft';
import { ReceiptForm } from '../../inventory/ReceiptForm';
import { inventoryHash } from '../../inventory/route';
import { useTexts } from '../../i18n/context';
import { describePhotoFailure } from '../../photo/failures';
import { preparePhoto } from '../../photo/preparePhoto';
import { describeElsewhere, hasThemElsewhere } from '../../photo/status';
import { FileInput } from '../../pictures/FileInput';
import { findFiscalCode } from '../../receipts/fiscalCode';
import { readQrCodes } from '../../scan/readQrCodes';
import { newId } from '../../store/newId';
import type { BusinessSession } from '../BusinessSession';
import { useMoneyTexts } from './moneyTexts';
import { maxCandidates, readReceipt, type ScannedReceipt } from './scannedReceipt';

/** Whoever can change that does it in the settings. */
const settingsCodes: readonly (string | undefined)[] = ['no_engine', 'no_key', 'key_refused', 'limit_reached', 'total_reached'];

interface Ready {
  readonly mode: RecognitionMode;
  readonly items: readonly StockItem[];
}

type Step =
  | { readonly kind: 'opening' }
  | { readonly kind: 'notOpened'; readonly problem: Problem }
  /** Nobody has set up what reads the photos, or its owner has the free ones elsewhere. */
  | { readonly kind: 'off'; readonly isElsewhere: boolean }
  | { readonly kind: 'choose' }
  | { readonly kind: 'reading'; readonly doing: 'shrinking' | 'looking' }
  /** `again`: the same photo can be sent once more. */
  | { readonly kind: 'notRead'; readonly problem: Problem; readonly again: Photo | null; readonly inSettings: boolean }
  /** `key`: with the same one it is saved once, however often it is tried. */
  | { readonly kind: 'read'; readonly scanned: ScannedReceipt; readonly key: string };

interface Photo {
  readonly original: File;
  readonly smaller: Blob;
}

interface ScanReceiptProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly api: InventoryApi;
  readonly onSaved: () => void;
  /** Without saving. `isStale`: what the page shows may no longer be so. */
  readonly onClose: (isStale: boolean) => void;
}

/** A photo of a receipt for what the business bought (PLAN.md D32): what was read is put right, and only then saved. The stock stays as it is. */
export function ScanReceipt({ session, business, api, onSaved, onClose }: ScanReceiptProps) {
  const texts = useTexts();
  const { t: say, language } = texts;
  const t = useMoneyTexts();
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [ready, setReady] = useState<Ready | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'opening' });
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [currency, setCurrency] = useState('');
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const [problems, setProblems] = useState<ReceiptProblems & { readonly currency?: true }>(nothingWrong);
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** It is at the server already: there is nothing left to save. */
  const [isKnown, setIsKnown] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  // The language can change while it is open.
  const latestTexts = useRef(texts);
  useEffect(() => {
    latestTexts.current = texts;
  });

  useEffect(() => {
    let live = true;
    void Promise.all([api.getCapabilities(), api.getItems()]).then(([capabilities, items]) => {
      if (!live) {
        return;
      }
      if (!capabilities.ok || !items.ok) {
        setStep({ kind: 'notOpened', problem: describeFailure((capabilities.ok ? items : capabilities) as InventoryFailure, latestTexts.current) });
        return;
      }
      const { recognition, modes, allowance } = capabilities.value;
      setReady({ mode: modes.length === 0 || modes.includes('receipt') ? 'receipt' : 'auto', items: items.value });
      setStep(recognition ? { kind: 'choose' } : { kind: 'off', isElsewhere: hasThemElsewhere(allowance) });
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const start = (doing: 'shrinking' | 'looking'): AbortSignal => {
    running.current?.abort();
    running.current = new AbortController();
    setStep({ kind: 'reading', doing });
    return running.current.signal;
  };

  const look = async (photo: Photo): Promise<void> => {
    if (ready === null) {
      return;
    }
    const signal = start('looking');
    const candidates = ready.items.slice(0, maxCandidates);
    const [result, codes] = await Promise.all([
      api.recognize(
        photo.smaller,
        ready.mode,
        candidates.map(({ name }) => name),
        language,
        signal,
      ),
      __FEATURE_SCAN__ ? readQrCodes(photo.original, (found) => findFiscalCode(found) !== null) : [],
    ]);
    if (signal.aborted) {
      return;
    }
    if (!result.ok) {
      const { problem, again } = describePhotoFailure(result, latestTexts.current);
      setStep({ kind: 'notRead', problem, again: again ? photo : null, inSettings: settingsCodes.includes(result.code) });
      return;
    }
    const scanned = readReceipt(result.value, findFiscalCode(codes), candidates, latestTexts.current);
    if (scanned === null) {
      setStep({ kind: 'notRead', problem: { text: say('recognition.nothing') }, again: null, inSettings: false });
      return;
    }
    setDraft(scanned.draft);
    setCurrency(scanned.receipt.currency);
    setStep({ kind: 'read', scanned, key: newId() });
  };

  const pick = async (original: File): Promise<void> => {
    const signal = start('shrinking');
    const smaller = await preparePhoto(original);
    if (signal.aborted) {
      return;
    }
    if (smaller === null) {
      setStep({ kind: 'notRead', problem: { text: say('recognition.notPhoto') }, again: null, inSettings: false });
      return;
    }
    await look({ original, smaller });
  };

  const save = async (close: (saved: () => void) => void, { scanned, key }: Extract<Step, { kind: 'read' }>): Promise<void> => {
    if (draft === null || ready === null) {
      return;
    }
    setFailure(null);
    const checked = checkReceipt(draft, scanned.receipt, ready.items, texts);
    const paidIn = currency.trim().toUpperCase();
    const isCurrency = /^[A-Z]{3}$/.test(paidIn);
    if ('problems' in checked || !isCurrency) {
      const wrong = 'problems' in checked ? checked.problems : nothingWrong;
      setProblems({ ...wrong, ...(!isCurrency && { currency: true }) });
      setOpen(new Set([...open, ...wrong.lines.keys()]));
      setRefusals((n) => n + 1);
      return;
    }
    setProblems(nothingWrong);
    setBusy(true);
    for (const { itemId, size } of checked.edit.sizes) {
      const result = await insights.setPackSize(itemId, size);
      if (!result.ok) {
        setBusy(false);
        const name = ready.items.find((x) => x.id === itemId)?.name ?? '';
        setFailure(isGone(result) ? { text: say('inventory.itemGone', { name }) } : describeFailure(result, texts));
        return;
      }
    }
    const receipt = { ...withChange(scanned.receipt, checked.edit.change ?? {}), currency: paidIn };
    const result = await api.createReceipt(toRequest(receipt), key);
    setBusy(false);
    if (result.ok) {
      close(onSaved);
    } else if (result.code === 'receipt-exists') {
      setIsKnown(true);
      setFailure({ text: result.savedAt === undefined ? t('money.scan.known') : t('money.scan.knownSince', { date: texts.formatDate(new Date(result.savedAt)) }) });
    } else if (result.code === 'idempotency-key-conflict') {
      setIsKnown(true); // an earlier try arrived, although its answer did not
      setFailure({ text: t('money.scan.savedBefore') });
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  const settings =
    business.role === 'owner' ? (
      <Button component="a" variant="outlined" href={`${familyPath}${inventoryHash('recognition')}`} onClick={() => session.prepareFamily(business)} sx={{ textTransform: 'none' }}>
        {t('money.scan.off.open')}
      </Button>
    ) : (
      <Typography>{t('money.scan.off.member')}</Typography>
    );
  const choice = (
    <>
      <Typography>{t('money.scan.text')}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" startIcon={<PhotoCameraRounded />} onClick={() => camera.current?.click()}>
          {say('recognition.take')}
        </Button>
        <Button variant="outlined" startIcon={<ImageRounded />} onClick={() => files.current?.click()}>
          {say('recognition.choose')}
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary">
        {t('money.scan.privacy')}
      </Typography>
    </>
  );
  const waiting = (text: string) => (
    <Stack direction="row" spacing={2} role="status" sx={{ alignItems: 'center', py: 2 }}>
      <CircularProgress size={24} aria-hidden />
      <Typography>{text}</Typography>
    </Stack>
  );

  return (
    <FormDialog
      {...{ busy, failure, refusals }}
      title={t('money.scan')}
      unsaved={step.kind === 'read' && !isKnown ? t('money.scan.unsaved') : null}
      onSave={step.kind === 'read' && !isKnown ? (close) => void save(close, step) : null}
      onClose={() => onClose(isKnown)}
    >
      <Stack spacing={2} sx={{ alignItems: 'stretch' }}>
        {step.kind === 'opening' && waiting(t('money.scan.loading'))}
        {step.kind === 'notOpened' && (
          <>
            <ProblemAlert problem={step.problem} />
            <Box>
              <Button
                variant="outlined"
                onClick={() => {
                  setStep({ kind: 'opening' });
                  setAttempt((n) => n + 1);
                }}
              >
                {say('common.tryAgain')}
              </Button>
            </Box>
          </>
        )}
        {step.kind === 'off' && (
          <>
            <Alert severity="info">{step.isElsewhere ? describeElsewhere(business.role === 'owner', texts) : t('money.scan.off')}</Alert>
            <Box>{settings}</Box>
          </>
        )}
        {step.kind === 'notRead' && (
          <>
            <ProblemAlert problem={step.problem} />
            {step.inSettings && <Box>{settings}</Box>}
            {step.again !== null && (
              <Box>
                <Button
                  variant="outlined"
                  onClick={() => {
                    if (step.again !== null) {
                      void look(step.again);
                    }
                  }}
                >
                  {say('common.tryAgain')}
                </Button>
              </Box>
            )}
          </>
        )}
        {(step.kind === 'choose' || step.kind === 'notRead') && choice}
        {step.kind === 'reading' && waiting(say(step.doing === 'shrinking' ? 'recognition.shrinking' : 'recognition.looking'))}
        {step.kind === 'read' && draft !== null && ready !== null && (
          <>
            <Typography>{t(step.scanned.draft.day === '' || step.scanned.draft.total === '' ? 'money.scan.missing' : 'money.scan.checkRead')}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t('money.scan.stockStays')}
            </Typography>
            <ReceiptForm
              {...{ draft, problems, open }}
              currency={currency.trim() === '' ? step.scanned.receipt.currency : currency.trim().toUpperCase()}
              items={ready.items}
              nameOf={(lineId) => step.scanned.receipt.lines.find(({ id }) => id === lineId)?.name ?? ''}
              onOpen={setOpen}
              onEdit={(change, settled) => {
                setDraft((current) => current && { ...current, ...change });
                setProblems((current) => ({ ...current, ...settled }));
              }}
            />
            <TextField
              size="small"
              label={say('recognition.receipt.currency')}
              autoComplete="off"
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                setProblems((current) => ({ ...current, currency: undefined }));
              }}
              error={problems.currency}
              helperText={problems.currency ? say('recognition.receipt.currencyWrong') : undefined}
              slotProps={{ htmlInput: { maxLength: 3 } }}
              sx={{ maxWidth: 160 }}
            />
          </>
        )}
      </Stack>
      {/* They stay in the page while the camera is open. */}
      <FileInput ref={camera} camera label={say('recognition.fromCamera')} onPicked={pick} onNone={() => undefined} />
      <FileInput ref={files} label={say('recognition.fromDevice')} onPicked={pick} onNone={() => undefined} />
    </FormDialog>
  );
}
