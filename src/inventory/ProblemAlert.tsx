import type { ReactNode } from 'react';
import Alert, { type AlertProps } from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import type { Problem } from './failures';

interface ProblemAlertProps {
  readonly problem: Problem;
  readonly severity?: AlertProps['severity'];
  readonly sx?: AlertProps['sx'];
}

/** A failure in the user's language; what InventoryService itself says about it (in English) opens under "Details". */
export function ProblemAlert({ problem, severity = 'error', sx }: ProblemAlertProps): ReactNode {
  const { t } = useTexts();
  return (
    <Alert severity={severity} sx={sx}>
      {problem.text}
      {problem.details !== undefined && (
        <details>
          <summary>{t('inventory.failure.details')}</summary>
          <span lang="en" style={{ overflowWrap: 'anywhere' }}>
            {problem.details}
          </span>
        </details>
      )}
    </Alert>
  );
}
