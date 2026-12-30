// In-memory RecognitionService as InventoryService passes it on (INV-092), for component tests: the rules of its
// docs/api.md that the settings screen relies on (admin key, one key per engine, a PUT that replaces modes and limits,
// a removed key falls back to the configuration's, when it is ready).
import {
  recognitionModes,
  type Capabilities,
  type InventoryFailure,
  type InventoryResult,
  type RecognitionAllowance,
  type RecognitionAdmin,
  type RecognitionChoices,
  type RecognitionEngine,
  type RecognitionEngineKey,
  type RecognitionMode,
  type RecognitionSettings,
  type RecognitionTest,
  type RecognitionUsage,
} from '../inventory/client';

export const adminKey = 'admin-key-of-the-tests';

/** An engine for tests: needs a key and has none. */
export function engine(name: string, extra: Partial<RecognitionEngine> = {}): RecognitionEngine {
  return { name, kind: 'anthropic', models: [`${name}-small`, `${name}-large`], needsKey: true, key: null, ...extra };
}

export const enteredKey = (last4: string | null, setAt = '2026-12-23T08:00:00Z'): RecognitionEngineKey => ({ last4, setAt, isConfigured: false });
export const configuredKey = (last4: string | null): RecognitionEngineKey => ({ last4, setAt: null, isConfigured: true });

type Method = keyof RecognitionAdmin;

export class FakeRecognitionService {
  settings: RecognitionSettings;
  usage: RecognitionUsage;
  /** What the plan of the household includes, while `settings.usesKey` is `included` (INV-098). */
  allowance: RecognitionAllowance = { plan: 'free', limit: { photos: 10, left: 10 } };
  /** The kinds of photos that are included. */
  includedModes: readonly RecognitionMode[] = [...recognitionModes, 'auto'];
  /** Pictures of what is looked for on a shelf can go along. */
  takesPictures = false;
  /** The included photos of the whole installation are used up. */
  isTotalReached = false;
  /** What the next tests answer. */
  testResult: RecognitionTest = { ok: true, code: null };
  adminKey = adminKey;
  /** The keys RecognitionService's own configuration has, by engine. */
  configured: Readonly<Record<string, RecognitionEngineKey>> = {};
  readonly calls: Method[] = [];
  /** Every key that was set, in order. */
  readonly keys: { readonly engine: string; readonly key: string }[] = [];
  /** Every accepted PUT of modes and limits. */
  readonly saved: RecognitionChoices[] = [];
  /** The next call of a method answers this failure instead. */
  readonly failNext = new Map<Method, InventoryFailure>();

  constructor(settings: Partial<RecognitionSettings> = {}, usage: Partial<RecognitionUsage> = {}) {
    const engines = settings.engines ?? [engine('claude')];
    const first = engines.length === 0 ? null : { engine: engines[0].name, model: engines[0].models[0] };
    this.settings = {
      engines,
      modes: { item: first, receipt: first, cart: first, shelf: null },
      monthlyPhotoLimit: null,
      monthlyCostLimit: null,
      ...settings,
    };
    this.usage = { month: '2026-12', photos: 0, estimatedCost: 0, photosWithoutCost: 0, currency: 'USD', ...usage };
  }

  /** What `GET /api/capabilities` reports. */
  get capabilities(): Pick<Capabilities, 'recognition' | 'modes' | 'pictures' | 'allowance'> {
    return { recognition: this.isReady, modes: this.isReady ? this.usableModes : [], pictures: this.takesPictures, allowance: this.settings.usesKey === 'included' ? this.allowance : null };
  }

  /** Why a photo is not even looked at. */
  get refusal(): 'limit_reached' | 'total_reached' | null {
    const isIncluded = this.settings.usesKey === 'included';
    return this.isReady ? null : isIncluded && this.allowance.limit?.left !== 0 ? 'total_reached' : 'limit_reached';
  }

  private get usableModes(): readonly RecognitionMode[] {
    const { engines, modes, usesKey } = this.settings;
    if (usesKey === 'included') {
      return this.includedModes;
    }
    const usable = recognitionModes.filter((mode) => engines.some((x) => x.name === modes[mode]?.engine && (x.key !== null || !x.needsKey)));
    return usable.includes('cart') ? [...usable, 'auto'] : usable;
  }

  private get isReady(): boolean {
    const { monthlyPhotoLimit, monthlyCostLimit, usesKey } = this.settings;
    if (usesKey === 'included') {
      return this.allowance.limit?.left !== 0 && !this.isTotalReached;
    }
    return this.usableModes.length > 0 && this.usage.photos < (monthlyPhotoLimit ?? Infinity) && this.usage.estimatedCost < (monthlyCostLimit ?? Infinity);
  }

  private setKeyOf(name: string, key: RecognitionEngineKey | null): void {
    this.settings = { ...this.settings, engines: this.settings.engines.map((x) => (x.name === name ? { ...x, key } : x)) };
  }

  /** The calls with this admin key; null for none. */
  admin(key: string | null): RecognitionAdmin {
    const answer = async <T>(method: Method, engineName: string | null, value: () => T): Promise<InventoryResult<T>> => {
      this.calls.push(method);
      const failure = this.failNext.get(method);
      this.failNext.delete(method);
      if (failure !== undefined) {
        return failure;
      }
      if (key !== this.adminKey) {
        return { ok: false, status: 401, code: 'unauthorized', title: 'Unauthorized.', detail: 'A valid X-Admin-Key header is required.' };
      }
      if (engineName !== null && !this.settings.engines.some((x) => x.name === engineName)) {
        return { ok: false, status: 404, code: 'not_found', title: 'Unknown engine.' };
      }
      return { ok: true, value: value() };
    };
    return {
      getSettings: () => answer('getSettings', null, () => this.settings),
      saveChoices: async (choices) => {
        if (choices.usesKey !== undefined && this.settings.usesKey === undefined) {
          return { ok: false, status: 400, code: 'bad_request', title: 'There is no included key.' };
        }
        return answer('saveChoices', null, () => {
          this.saved.push(choices);
          this.settings = { ...this.settings, ...choices };
        });
      },
      setKey: (name, next) =>
        answer('setKey', name, () => {
          this.keys.push({ engine: name, key: next });
          this.setKeyOf(name, enteredKey(next.length < 12 ? null : next.slice(-4)));
        }),
      removeKey: (name) => answer('removeKey', name, () => this.setKeyOf(name, this.configured[name] ?? null)),
      test: (name) => answer('test', name, () => this.testResult),
      getUsage: () => answer('getUsage', null, () => this.usage),
    };
  }
}
