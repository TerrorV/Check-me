import { lazy, Suspense, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ReceiptLongRounded from '@mui/icons-material/ReceiptLongRounded';
import type { Household } from '../../account/api';
import type { InventoryApi } from '../../inventory/client';
import { useInsightsTexts } from '../../inventory/insightsTexts';
import { SpendingView } from '../../inventory/SpendingView';
import type { BusinessSession } from '../BusinessSession';
import { PageBoundary } from '../PageBoundary';
import { useMoneyTexts } from './moneyTexts';

// The code and the texts for photos load with the first one.
const ScanReceipt = __FEATURE_RECOGNITION__
  ? lazy(async () => {
      const [{ ScanReceipt: Dialog }, { PhotoTexts }] = await Promise.all([import('./ScanReceipt'), import('./PhotoTexts')]);
      return {
        default: (props: Parameters<typeof Dialog>[0]) => (
          <PhotoTexts>
            <Dialog {...props} />
          </PhotoTexts>
        ),
      };
    })
  : null;

interface SpendingPartProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly api: InventoryApi;
}

/** What the business paid, by its receipts, and a receipt to scan. */
export function SpendingPart({ session, business, api }: SpendingPartProps) {
  const t = useMoneyTexts();
  const say = useInsightsTexts();
  const [isScanning, setIsScanning] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [version, setVersion] = useState(0);
  const close = (isStale: boolean): void => {
    setIsScanning(false);
    if (isStale) {
      setVersion((n) => n + 1);
    }
  };
  return (
    <>
      {ScanReceipt !== null && (
        <Box>
          <Button
            variant="contained"
            startIcon={<ReceiptLongRounded />}
            onClick={() => {
              setIsSaved(false);
              setIsScanning(true);
            }}
          >
            {t('money.scan')}
          </Button>
        </Box>
      )}
      {isSaved && (
        <Alert severity="success" role="status" onClose={() => setIsSaved(false)}>
          {say('insights.receipt.saved')}
        </Alert>
      )}
      <Box sx={{ mx: -2 }}>
        <SpendingView api={api} withoutSales version={version} />
      </Box>
      {ScanReceipt !== null && isScanning && (
        <PageBoundary>
          <Suspense fallback={null}>
            <ScanReceipt
              {...{ session, business, api }}
              onSaved={() => {
                setIsSaved(true);
                close(true);
              }}
              onClose={close}
            />
          </Suspense>
        </PageBoundary>
      )}
    </>
  );
}
