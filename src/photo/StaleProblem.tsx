import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import { useTexts } from '../i18n/context';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';

interface StaleProblemProps {
  readonly problem: Problem;
  readonly busy: boolean;
  readonly onAgain: () => void;
}

/** Why the settings could not be read again; what shows below is then the last that was read. */
export function StaleProblem({ problem, busy, onAgain }: StaleProblemProps) {
  const { t } = useTexts();
  return (
    <Stack spacing={1}>
      <ProblemAlert problem={{ ...problem, text: `${problem.text} ${t('recognition.settings.failure.stale')}` }} />
      <div>
        <Button variant="outlined" disabled={busy} onClick={onAgain}>
          {t('inventory.tryAgain')}
        </Button>
      </div>
    </Stack>
  );
}
