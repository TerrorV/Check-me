import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { useListStore } from '../store/StoreContext';
import type { ListView, RefusedPicture } from '../store/types';

/** Says which pictures the server did not take: they are gone from this device as well. */
export function RefusedPictures({ list }: { readonly list: ListView }) {
  const { t, formatList } = useTexts();
  const store = useListStore();
  const namesFor = (reason: RefusedPicture['reason']): readonly string[] =>
    (list.refusedPictures ?? [])
      .filter((x) => x.reason === reason)
      .flatMap(({ itemId }) => list.items.filter((item) => item.id === itemId).map((item) => item.name));
  const [full, other] = [namesFor('full'), namesFor('other')];
  return full.length + other.length === 0 ? null : (
    <Alert severity="warning" onClose={() => store.dismissRefusedPictures()} sx={{ overflowWrap: 'anywhere' }}>
      {full.length > 0 && <div>{t('picture.full', { names: formatList(full) })}</div>}
      {other.length > 0 && <div>{t('picture.refused', { names: formatList(other) })}</div>}
    </Alert>
  );
}
