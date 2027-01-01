import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import type { SyncedStores } from './SyncedStores';
import { maxPlacements, maxSections, type RefusedChange, type StoreView } from './types';

function refusedText({ t }: Texts, { type, name = '', reason }: RefusedChange): string {
  if (type === 'moveSection' && reason === 'not_found') {
    return t('stores.refused.move');
  }
  switch (reason) {
    case 'name_taken':
      return t('stores.refused.nameTaken', { name });
    case 'not_found':
      return t(type === 'place' ? 'stores.refused.place' : type === 'setAisle' ? 'stores.refused.aisle' : 'stores.refused.sectionGone', { name });
    case 'store_full':
      return type === 'place'
        ? t('stores.refused.placesFull', { name, max: maxPlacements })
        : t('stores.refused.full', { name, max: maxSections });
    case 'no_map':
      return t('stores.refused.noMap', { name });
    case 'out_of_bounds':
      return type === 'setMap' ? t('stores.refused.mapTooSmall') : t('stores.refused.boxOutside', { name });
    default:
      return t('stores.refused.other');
  }
}

/** The changes to a store that the server did not accept, until the user closes the message. */
export function RefusedChanges({ stores, store }: { readonly stores: SyncedStores; readonly store: StoreView }) {
  const texts = useTexts();
  return (
    store.refused.length > 0 && (
      <Alert severity="warning" onClose={() => void stores.dismissRefused(store.id)}>
        <AlertTitle>{texts.t('stores.refused.title')}</AlertTitle>
        {store.refused.map((change) => (
          <div key={change.opId}>{refusedText(texts, change)}</div>
        ))}
      </Alert>
    )
  );
}
