import { useEffect, useState } from 'react';
import { useListStore } from '../store/StoreContext';
import type { Item } from '../store/types';

/**
 * The picture that an item of the same name had on the open list before it was removed, for one without a picture
 * (PLAN.md D34); null for none. It is of use where photos are recognised, so other builds have none.
 */
export function useEarlierPicture(item: Item | undefined): Blob | null {
  const store = useListStore();
  const [found, setFound] = useState<{ readonly itemId: string; readonly name: string; readonly picture: Blob | null } | null>(null);
  const wanted = __FEATURE_RECOGNITION__ && item !== undefined && item.picture === undefined ? item : undefined;
  const [itemId, name] = [wanted?.id, wanted?.name];

  useEffect(() => {
    if (itemId === undefined || name === undefined) {
      return;
    }
    let live = true;
    void store.findEarlierPicture(name).then((picture) => {
      if (live) {
        setFound({ itemId, name, picture });
      }
    });
    return () => {
      live = false;
      setFound(null); // it may be used or gone by the next time
    };
  }, [store, itemId, name]);

  return found !== null && found.itemId === itemId && found.name === name ? found.picture : null;
}
