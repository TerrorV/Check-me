import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { ListView } from '../store/types';
import { findDocument, type AccountSession } from './AccountSession';
import { AddToHouseholdDialog } from './AddToHouseholdDialog';
import { describeDocument } from './describeDocument';
import { documentsHash } from './route';
import { useAccount } from './useAccount';

/** Above the open list of someone with an account: which one it is, and who else can open it. */
export function ListHeading({ account, list }: { readonly account: AccountSession; readonly list: ListView }) {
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
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, px: 2, pt: 1 }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            {found !== null && (
              <>
                <Typography variant="subtitle1" component="h2" sx={{ overflowWrap: 'anywhere' }}>
                  {found.document.name}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                  {me.parties.length > 1 && `${found.household.name} · `}
                  {describeDocument(found.document, texts)}
                </Typography>
              </>
            )}
          </Box>
          <Button component="a" href={documentsHash} size="small" sx={{ flexShrink: 0 }}>
            {t('documents.all')}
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
