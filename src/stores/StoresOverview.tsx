import { useState } from 'react';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import LinkRounded from '@mui/icons-material/LinkRounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { useTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { newId } from '../store/newId';
import { OpenStoreDialog } from './OpenStoreDialog';
import { storeHash } from './route';
import type { HouseholdStores } from './StoresSection';
import type { SyncedStores } from './SyncedStores';
import { maxStoreNameLength, type StoreView } from './types';

interface StoresOverviewProps {
  readonly stores: SyncedStores;
  readonly views: readonly StoreView[];
  /** Where a new store goes; undefined for someone without a household. */
  readonly household: HouseholdStores | undefined;
  /** A list's code was scanned where a store's was expected. */
  readonly onScannedList: (listId: string) => void;
  /** An invitation to a household was scanned; gets its token. Without it the app has no accounts. */
  readonly onInvitation: ((token: string) => void) | undefined;
}

/** The stores this device knows; there is no list of stores on the server. */
export function StoresOverview({ stores, views, household, onScannedList, onInvitation }: StoresOverviewProps) {
  const { t, language } = useTexts();
  const [dialog, setDialog] = useState<'new' | 'open' | null>(null);
  /** The store being made: the same ID for every try of one dialog. */
  const [storeId, setStoreId] = useState('');
  const known = views
    .filter((store) => store.state === 'ready')
    .sort((a, b) => a.name.localeCompare(b.name, language) || a.id.localeCompare(b.id));
  const go = (storeId: string): void => {
    window.location.hash = storeHash(storeId);
  };

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {known.length === 0 ? (
        <Typography color="text.secondary">{t('stores.none')}</Typography>
      ) : (
        <List aria-label={t('stores.known')} disablePadding>
          {known.map((store) => (
            <ListItem key={store.id} disablePadding>
              <ListItemButton component="a" href={storeHash(store.id)}>
                <ListItemIcon>
                  <StorefrontRounded />
                </ListItemIcon>
                <ListItemText
                  primary={store.name}
                  secondary={t('stores.sectionCount', { count: store.sections.length })}
                  sx={{ overflowWrap: 'anywhere' }}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      )}
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => {
            setStoreId(newId());
            setDialog('new');
          }}
        >
          {t('stores.new')}
        </Button>
        <Button startIcon={<LinkRounded />} onClick={() => setDialog('open')}>
          {t('stores.link.open')}
        </Button>
      </Stack>
      {dialog === 'new' && (
        <NameDialog
          title={t('stores.new')}
          submitLabel={t('stores.create')}
          maxLength={maxStoreNameLength}
          onSubmit={async (name) => {
            if (household === undefined) {
              go(await stores.create(name));
              return null;
            }
            const problem = await household.create(storeId, name);
            if (problem === null) {
              go(storeId);
            }
            return problem;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'open' && (
        <OpenStoreDialog onOpen={go} onOpenList={onScannedList} onInvitation={onInvitation} onClose={() => setDialog(null)} />
      )}
    </Stack>
  );
}
