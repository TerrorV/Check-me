import { useEffect, useState } from 'react';
import type { InventoryApi } from '../inventory/client';

/**
 * InventoryService when it can recognise photos (PLAN.md D14), else null: there is no inventory, it has no engine, it has
 * not answered, or the brand has recognition switched off. Asked when the screen opens, when the connection comes back and
 * when it is another inventory.
 */
export function useRecognition(inventory: () => InventoryApi | null): InventoryApi | null {
  const [found, setFound] = useState<{ readonly by: typeof inventory; readonly api: InventoryApi } | null>(null);

  useEffect(() => {
    if (!__FEATURE_RECOGNITION__) {
      return;
    }
    let stopped = false;
    const ask = async (): Promise<void> => {
      const api = navigator.onLine ? inventory() : null;
      if (api === null) {
        return;
      }
      const capabilities = await api.getCapabilities();
      if (!stopped && capabilities.ok) {
        setFound(capabilities.value.recognition ? { by: inventory, api } : null);
      }
    };
    const onOnline = (): void => void ask();
    void ask();
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      window.removeEventListener('online', onOnline);
    };
  }, [inventory]);

  return found?.by === inventory ? found.api : null;
}
