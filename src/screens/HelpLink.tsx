import Button from '@mui/material/Button';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import { brand } from '../brand';
import { useSharedTexts } from '../i18n/context';

/** The brand's help page; nothing for a brand without one. */
export function HelpLink() {
  const { t } = useSharedTexts();
  return brand.supportUrl === null ? null : (
    <Button startIcon={<HelpOutlineRounded />} href={brand.supportUrl} target="_blank" rel="noreferrer" sx={{ textTransform: 'none' }}>
      {t('app.help')}
    </Button>
  );
}
