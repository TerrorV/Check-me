import { useEffect, useState } from 'react';
import type { InventoryApi } from '../inventory/client';
import { readInventorySettings, type InventorySettings } from '../inventory/settings';

/**
 * InventoryService when it can recognise photos (PLAN.md D14), else null: the inventory section is not configured,
 * it has no engine, or it has not answered, or the brand has recognition switched off. Asked when the screen opens and when the connection comes back.
 */
export function useRecognition(inventoryApi: (settings: InventorySettings) => InventoryApi): InventoryApi | null {
  const [api, setApi] = useState<InventoryApi | null>(null);

  useEffect(() => {
    if (!__FEATURE_RECOGNITION__) {
      return;
    }
    let stopped = false;
    const ask = async (): Promise<void> => {
      const settings = readInventorySettings();
      if (settings === null || !navigator.onLine) {
        return;
      }
      const inventory = inventoryApi(settings);
      const capabilities = await inventory.getCapabilities();
      if (!stopped && capabilities.ok) {
        setApi(capabilities.value.recognition ? inventory : null);
      }
    };
    const onOnline = (): void => void ask();
    void ask();
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      window.removeEventListener('online', onOnline);
    };
  }, [inventoryApi]);

  return api;
}
