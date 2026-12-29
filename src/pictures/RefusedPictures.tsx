import Alert from '@mui/material/Alert';
import { useTexts } from '../i18n/context';
import { useListStore } from '../store/StoreContext';
import type { ListView, RefusedPicture } from '../store/types';

interface RefusedPicturesProps {
  readonly list: ListView;
  /** Only about this item, where it is being edited; it is said on the list as well until it was read there. */
  readonly itemId?: string;
}

/** Says which pictures the server did not take: they are gone from this device as well. */
export function RefusedPictures({ list, itemId: only }: RefusedPicturesProps) {
  const { t, formatList } = useTexts();
  const store = useListStore();
  const namesFor = (reason: RefusedPicture['reason']): readonly string[] =>
    (list.refusedPictures ?? [])
      .filter((x) => x.reason === reason && (only === undefined || x.itemId === only))
      .flatMap(({ itemId }) => list.items.filter((item) => item.id === itemId).map((item) => item.name));
  const [full, other] = [namesFor('full'), namesFor('other')];
  return full.length + other.length === 0 ? null : (
    <Alert
      severity="warning"
      onClose={only === undefined ? () => store.dismissRefusedPictures() : undefined}
      sx={{ overflowWrap: 'anywhere', my: only === undefined ? 0 : 1 }}
    >
      {full.length > 0 && <div>{t('picture.full', { names: formatList(full) })}</div>}
      {other.length > 0 && <div>{t('picture.refused', { names: formatList(other) })}</div>}
    </Alert>
  );
}
