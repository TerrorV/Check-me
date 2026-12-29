import type {
  InventoryResult,
  RecognitionAdmin,
  RecognitionChoices,
  RecognitionEngine,
  RecognitionKeyChoice,
  RecognitionSettings,
  RecognitionTest,
} from '../inventory/client';
import { photoModes } from './modes';

export const hasItsKey = ({ needsKey, key }: RecognitionEngine): boolean => !needsKey || key !== null;

/** Whether some kind of photo goes to a service that can be used with the household's own key. */
export function canReadPhotos({ engines, modes }: Pick<RecognitionSettings, 'engines' | 'modes'>): boolean {
  return photoModes.some((mode) => engines.some((engine) => engine.name === modes[mode]?.engine && hasItsKey(engine)));
}

/** All that is chosen, to send it back with a change: what a PUT leaves out is off. */
function choicesOf({ modes, monthlyPhotoLimit, monthlyCostLimit }: RecognitionSettings): RecognitionChoices {
  return { modes, monthlyPhotoLimit, monthlyCostLimit };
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
  const model = engines.find((x) => x.name === engine)?.models[0];
  const readsNone = model !== undefined && !canReadPhotos({ engines, modes: settings.modes });
  if (!readsNone && settings.usesKey !== 'included') {
    return tested;
  }
  const choice = readsNone ? { engine, model } : null;
  const saved = await admin.saveChoices({
    ...choicesOf(settings),
    ...(choice !== null && { modes: { ...settings.modes, item: choice, receipt: choice, cart: choice } }),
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
