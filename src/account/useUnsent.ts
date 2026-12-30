import { useEffect, useState } from 'react';
import type { CountsUnsent } from './people';

/** How many changes would be lost now; null until counted. Meanwhile it tries to send them. */
export function useUnsent(account: CountsUnsent): readonly [count: number | null, recount: () => Promise<number>] {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let stopped = false;
    const show = async (): Promise<void> => {
      const unsent = await account.unsent();
      if (!stopped) {
        setCount(unsent);
      }
    };
    void show()
      .then(() => account.sendUnsent())
      .then(show);
    return () => {
      stopped = true;
    };
  }, [account]);
  const recount = async (): Promise<number> => {
    const unsent = await account.unsent();
    setCount(unsent);
    return unsent;
  };
  return [count, recount];
}
