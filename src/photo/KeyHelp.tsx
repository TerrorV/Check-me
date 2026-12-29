import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { RecognitionEngine } from '../inventory/client';
import { Disclosure } from './Disclosure';

/** Where the keys of Claude are made (checked 2026-12-29). */
const claudeConsole = 'https://platform.claude.com/settings/keys';

interface KeyHelpProps {
  readonly engines: readonly RecognitionEngine[];
  readonly open: boolean;
}

/** Where a key comes from, who pays and where the photos go. */
export function KeyHelp({ engines, open }: KeyHelpProps) {
  const { t } = useTexts();
  const isClaude = ({ kind }: RecognitionEngine): boolean => kind === 'anthropic';
  return (
    <Disclosure label={t('recognition.key.from')} open={open}>
      <Stack spacing={1.5} sx={{ pt: 1 }}>
        {engines.some(isClaude) && (
          <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
            <Typography component="li" variant="body2">
              {t('recognition.key.claude.account')}{' '}
              <Link href={claudeConsole} target="_blank" rel="noreferrer">
                {t('recognition.key.claude.open')}
              </Link>
            </Typography>
            <Typography component="li" variant="body2">
              {t('recognition.key.claude.credit')}
            </Typography>
            <Typography component="li" variant="body2">
              {t('recognition.key.claude.create')}
            </Typography>
          </Stack>
        )}
        {!engines.every(isClaude) && <Typography variant="body2">{t('recognition.key.other')}</Typography>}
        <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
          {(['aboutBill', 'aboutLimit', 'aboutPhotos', 'aboutLogin'] as const).map((key) => (
            <Typography key={key} component="li" variant="body2">
              {t(`recognition.settings.${key}`)}
            </Typography>
          ))}
        </Stack>
      </Stack>
    </Disclosure>
  );
}
