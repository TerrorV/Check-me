// The calls for what an item has besides its stock: where it is kept, and its barcodes.
import { toStockItem, type InventoryCalls, type InventoryResult, type StockItem, type StockLocation } from './client';

export interface PlacesApi {
  createPlace(name: string): Promise<InventoryResult<StockLocation>>;
  /** It is kept in these places and in no other. */
  setPlaces(itemId: number, placeIds: readonly number[]): Promise<InventoryResult<StockItem>>;
  /** From then on the barcode finds this item. 409 `barcode-taken`: another one has it. */
  linkBarcode(itemId: number, barcode: string): Promise<InventoryResult<StockItem>>;
}

export function createPlacesApi({ client, call }: InventoryCalls): PlacesApi {
  return {
    createPlace: (name) => call(() => client.POST('/api/Locations', { body: { name } }), ({ id, name: saved }) => ({ id: id ?? 0, name: saved ?? name })),
    setPlaces: (id, placeIds) => call(() => client.PUT('/api/Items/{id}/locations', { params: { path: { id } }, body: [...placeIds] }), toStockItem),
    linkBarcode: (id, code) => call(() => client.PUT('/api/Items/{id}/barcodes/{code}', { params: { path: { id, code } }, body: {} }), toStockItem),
  };
}
