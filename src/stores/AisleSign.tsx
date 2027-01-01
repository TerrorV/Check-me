import Box from '@mui/material/Box';
import { useTexts } from '../i18n/context';

/** The number of an aisle, as on the sign that hangs over it. */
export function AisleSign({ aisle }: { readonly aisle: number }) {
  const { t, formatNumber } = useTexts();
  return (
    <Box
      component="span"
      role="img"
      aria-label={t('stores.aisle', { aisle })}
      sx={{
        display: 'inline-block',
        flexShrink: 0,
        minWidth: 24,
        px: '4px',
        border: '1px solid',
        borderColor: 'text.secondary',
        borderRadius: 1,
        bgcolor: 'background.paper',
        color: 'text.primary',
        fontSize: 14,
        fontWeight: 'bold',
        lineHeight: '20px',
        textAlign: 'center',
      }}
    >
      {formatNumber(aisle)}
    </Box>
  );
}
