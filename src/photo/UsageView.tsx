import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { RecognitionSettings, RecognitionUsage } from '../inventory/client';

interface UsageViewProps {
  readonly usage: RecognitionUsage;
  readonly settings: RecognitionSettings;
}

/** This month's photos and what they cost, as far as RecognitionService can tell. */
export function UsageView({ usage, settings }: UsageViewProps) {
  const { t, formatMoney } = useTexts();
  const { photos, estimatedCost, photosWithoutCost, currency } = usage;
  const { monthlyPhotoLimit, monthlyCostLimit } = settings;
  const reached =
    (monthlyPhotoLimit !== null && photos >= monthlyPhotoLimit) || (monthlyCostLimit !== null && estimatedCost >= monthlyCostLimit);
  // RecognitionService answers 0 when it knows the cost of no photo.
  const isCostKnown = photos === 0 || photosWithoutCost < photos;
  return (
    <Stack spacing={1}>
      <Typography>{t('recognition.settings.photos', { count: photos })}</Typography>
      <Typography>
        {isCostKnown
          ? t('recognition.settings.cost', { cost: formatMoney(estimatedCost, currency) })
          : t('recognition.settings.costUnknown')}
      </Typography>
      <Typography variant="body2" color="textSecondary">
        {t('recognition.settings.costNote')}
        {photosWithoutCost > 0 && ` ${t('recognition.settings.withoutCost', { count: photosWithoutCost })}`}
      </Typography>
      {reached && <Alert severity="warning">{t('recognition.settings.limitReached')}</Alert>}
    </Stack>
  );
}
