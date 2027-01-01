import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';

// Names, the same in every language.
const openFoodFacts = 'Open Food Facts';
const openDatabaseLicense = 'ODbL';

/** The credit the Open Database License asks for where Open Food Facts data is shown. */
export function OpenFoodFactsCredit({ barcode }: { readonly barcode: string }) {
  const { t } = useTexts();
  return (
    <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
      {t('scan.credit')}{' '}
      <Link href={`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`} target="_blank" rel="noreferrer">
        {openFoodFacts}
      </Link>
      ,{' '}
      <Link href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
        {openDatabaseLicense}
      </Link>
    </Typography>
  );
}
