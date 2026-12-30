import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { ListView } from '../store/types';
import { findDocument, type AccountSession } from './AccountSession';
import { AddToHouseholdDialog } from './AddToHouseholdDialog';
import { householdsOf } from './api';
import { describeDocument } from './describeDocument';
import { useAccount } from './useAccount';

interface ListHeadingProps {
  readonly account: AccountSession;
  readonly list: ListView;
  /** Opens the dialog with the link of this list, which also opens another one by its link. */
  readonly onOpenList: () => void;
}

/** Above the open list of someone with an account: who else can open it. Its name is in the bar at the top. */
export function ListHeading({ account, list, onOpenList }: ListHeadingProps) {
  const texts = useTexts();
  const { t } = texts;
  const state = useAccount(account);
  const [adding, setAdding] = useState(false);
  const { me, household } = state;
  if (me === null) {
    return null;
  }
  const found = findDocument(state, list.id);
  const isLoose = found === null && list.onlyHere === true;

  return (
    <>
      {household !== null && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {found !== null && householdsOf(me).length > 1 && `${found.household.name} · `}
            {found !== null && describeDocument(found.document, texts)}
          </Typography>
          <Button size="small" onClick={onOpenList} sx={{ flexShrink: 0 }}>
            {t('app.openList')}
          </Button>
        </Box>
      )}
      {isLoose && (
        <Alert
          severity="info"
          sx={{ mx: 2, mt: 1, flexWrap: 'wrap' }}
          action={
            household !== null && (
              <Button color="inherit" size="small" onClick={() => setAdding(true)}>
                {t('documents.add.household')}
              </Button>
            )
          }
        >
          {t(household === null ? 'documents.onlyHere.noHousehold' : 'documents.onlyHere')}
        </Alert>
      )}
      {adding && household !== null && (
        <AddToHouseholdDialog
          account={account}
          household={household}
          document={{ id: list.id, kind: 'list', name: '', onlyHere: true }}
          onAdded={() => setAdding(false)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
