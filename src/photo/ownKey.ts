import {
  recognitionModes,
  type InventoryResult,
  type RecognitionAdmin,
  type RecognitionChoice,
  type RecognitionChoices,
  type RecognitionEngine,
  type RecognitionKeyChoice,
  type RecognitionSettings,
  type RecognitionTest,
} from '../inventory/client';

export const hasItsKey = ({ needsKey, key }: RecognitionEngine): boolean => !needsKey || key !== null;

/** Whether some kind of photo goes to a service that can be used with the household's own key. */
export function canReadPhotos({ engines, modes }: Pick<RecognitionSettings, 'engines' | 'modes'>): boolean {
  return recognitionModes.some((mode) => engines.some((engine) => engine.name === modes[mode]?.engine && hasItsKey(engine)));
}

/** All that is chosen, to send it back with a change: what a PUT leaves out is off. */
function choicesOf({ modes, monthlyPhotoLimit, monthlyCostLimit }: RecognitionSettings): RecognitionChoices {
  return { modes, monthlyPhotoLimit, monthlyCostLimit };
}

/**
 * What to read photos of a shelf with: small packs far away are the hard part, and the installation recommends its first
 * model for photos in general. In the trial on real shelves (RecognitionService REC-012) Sonnet found nearly everything and
 * Haiku missed 1 in 20. Null for an engine without models.
 */
function chooseForShelf({ name, models }: RecognitionEngine): RecognitionChoice | null {
  const model = models.find((x) => x.toLowerCase().includes('sonnet')) ?? models.at(0);
  return model === undefined ? null : { engine: name, model };
}

/** Null for an engine without models. */
function chooseForAll(engine: RecognitionEngine): RecognitionChoices['modes'] | null {
  const model = engine.models.at(0);
  if (model === undefined) {
    return null;
  }
  const choice = { engine: engine.name, model };
  return { item: choice, receipt: choice, cart: choice, shelf: chooseForShelf(engine) };
}

/** A choice for photos of a shelf with a service that can be used now, that for carts first; null when there is none. */
export function suggestForShelf({ engines, modes }: RecognitionSettings): RecognitionChoice | null {
  const usable = engines.filter(hasItsKey);
  const engine = usable.find(({ name }) => name === modes.cart?.engine) ?? usable.at(0);
  return engine === undefined ? null : chooseForShelf(engine);
}

export function switchShelfOn(admin: RecognitionAdmin, settings: RecognitionSettings, shelf: RecognitionChoice): Promise<InventoryResult<void>> {
  return admin.saveChoices({ ...choicesOf(settings), modes: { ...settings.modes, shelf } });
}

/** From the next photo on; the household's own key and choices are kept for later. */
export function switchKey(admin: RecognitionAdmin, settings: RecognitionSettings, usesKey: RecognitionKeyChoice): Promise<InventoryResult<void>> {
  return admin.saveChoices({ ...choicesOf(settings), usesKey });
}

/**
 * Tests the key of a service and, once it works, has photos read with it: instead of the included one, and for every kind
 * of photo when what is chosen cannot read any. The installation lists the model it recommends first.
 */
export async function tryKey(admin: RecognitionAdmin, settings: RecognitionSettings, engine: string): Promise<InventoryResult<RecognitionTest>> {
  const tested = await admin.test(engine);
  if (!tested.ok || !tested.value.ok) {
    return tested;
  }
  const engines = settings.engines.map((x) => (x.name === engine ? { ...x, needsKey: false } : x));
  const tried = engines.find((x) => x.name === engine);
  const modes = tried === undefined || canReadPhotos({ engines, modes: settings.modes }) ? null : chooseForAll(tried);
  if (modes === null && settings.usesKey !== 'included') {
    return tested;
  }
  const saved = await admin.saveChoices({
    ...choicesOf(settings),
    ...(modes !== null && { modes }),
    ...(settings.usesKey !== undefined && { usesKey: 'own' as const }),
  });
  return saved.ok ? tested : saved;
}

/** Saves a key and tries it out. One that does not work is saved all the same, but takes the place of nothing. */
export async function enterKey(
  admin: RecognitionAdmin,
  settings: RecognitionSettings,
  engine: string,
  key: string,
): Promise<InventoryResult<RecognitionTest>> {
  const saved = await admin.setKey(engine, key);
  return saved.ok ? tryKey(admin, settings, engine) : saved;
}
