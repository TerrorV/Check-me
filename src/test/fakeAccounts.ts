// In-memory gateway with accounts (docs/accounts-v1.md in Checkme.API) in front of FakeCheckmeServer: test sign-in,
// sessions, households with their lists, stores and stock, and who may open those.
import type { ExportSize, Household, HouseholdDocument, Me, Party, PartyExport, PartyKind, Role } from '../account/api';
import type { Batch, BatchRequest, DiscardRequest, FoodGroup, InventoryResult, MovementRequest, ReceiptRequest, RecognitionChoices, Sale, SaleRequest, StockAnswer, StockItem, StockMovement } from '../inventory/client';
import type { FakeBasket } from './fakeBasket';
import type { FakeInventoryApi } from './fakeInventory';
import type { FakeRecognitionService } from './fakeRecognition';
import { FakeCheckmeServer } from './fakeServer';
import { answerDay } from './fakeDay';
import { answerStock } from './fakeStock';

interface Account {
  readonly id: string;
  displayName: string;
}

interface FakeParty {
  name: string;
  kind: PartyKind;
  readonly members: Map<string, Role>;
}

interface FakeInvitation {
  readonly partyId: string;
  readonly invitedBy: string;
  readonly id: string;
  readonly role: Role;
  readonly expiresAt: string;
  usesLeft: number;
}

interface FakeDocument {
  readonly partyId: string;
  document: HouseholdDocument;
}

interface FakeSale {
  readonly id: number;
  readonly items: readonly { readonly itemId: number; readonly quantity: number }[];
  readonly memberId: string;
  undoneAt: string | null;
  undoneByMemberId: string | null;
}

interface Refusal {
  readonly status: number;
  readonly code: string;
  /** In seconds. */
  readonly retryAfter?: number;
}

interface FakeStock {
  readonly item: { readonly id: number; readonly name: string; amount: number };
  readonly movements: StockMovement[];
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string, retryAfter?: number): Response {
  const headers = { 'Content-Type': 'application/problem+json', ...(retryAfter !== undefined && { 'Retry-After': String(retryAfter) }) };
  return new Response(JSON.stringify({ status, code }), { status, headers });
}

let ids = 0;
function guid(): string {
  ids += 1;
  return `acc00000-0000-4000-8000-${String(ids).padStart(12, '0')}`;
}

export class FakeGateway {
  readonly checkme = new FakeCheckmeServer();
  /** `page`: accounts are off and the gateway answers unknown addresses with the app's page, as it does today. */
  accounts: 'on' | 'missing' | 'page' = 'on';
  /** Whose session the browser's cookie holds; all tabs share it. */
  cookie: string | null = null;
  readonly calls: { readonly method: string; readonly path: string; readonly by: string | null }[] = [];
  /** Refusals for the next calls, such as `{ 'DELETE /me': 409 }` with a code. */
  readonly refusals = new Map<string, Refusal>();
  /** No call about accounts gets an answer. */
  silent = false;
  /** Answers to `GET /me` wait for this on their way. */
  slowMe: Promise<void> | null = null;
  /** This call is carried out once more, but its answer gets lost. */
  loseAnswerTo: string | RegExp | null = null;
  /** Refuses every call like this, where the path has an ID the test does not know yet. */
  refusing: (Refusal & { readonly call: RegExp }) | null = null;
  private readonly people = new Map<string, Account>();
  private readonly parties = new Map<string, FakeParty>();
  private readonly documents = new Map<string, FakeDocument>();
  /** What each household has in stock. */
  private readonly stock = new Map<string, FakeStock[]>();
  /** The sales of each household, newest first. */
  private readonly sales = new Map<string, FakeSale[]>();
  /** The installation has an InventoryService; without one its addresses are unknown. */
  hasInventory = true;
  /** Names of barcodes, the same in every household. */
  readonly barcodes = new Map<string, string>();
  /** Answers about the stock of a household wait for this on their way. */
  readonly slowStock = new Map<string, Promise<void>>();
  /** What RecognitionService has of each household; without an entry the installation has no such service. */
  readonly recognition = new Map<string, FakeRecognitionService>();
  /** What each household ticked off lately. */
  readonly baskets = new Map<string, FakeBasket>();
  /** The receipts of each household, and what its photos show, all of them receipts; without one it keeps none. */
  readonly receipts = new Map<string, FakeInventoryApi>();
  /** The stock with best-before dates and the estimates of each household; without one its service is from before INV-113. */
  readonly dated = new Map<string, FakeInventoryApi>();
  /** A server with a mistake: it sends staff the prices of what they may read. */
  forgetsToHidePrices = false;
  /** What a business has in stock, makes and sells: its members see all of it, staff no prices (INV-116). */
  readonly counters = new Map<string, FakeInventoryApi>();
  /** API keys and admin keys that came from the browser; there must be none. */
  readonly keysSent: string[] = [];
  /** The file with everything a household has, by household; `finishExport` ends the making of one. */
  readonly exports = new Map<string, PartyExport>();
  exportSize: ExportSize = { lists: 3, stores: 2, pictures: 40, bytes: 12_400_000 };
  /** Open invitations by token. */
  private readonly invitations = new Map<string, FakeInvitation>();

  /** As the test provider does: the same name is the same account. Sets the cookie. */
  signIn(name: string): string {
    let account = [...this.people.entries()].find(([subject]) => subject === name)?.[1];
    if (account === undefined) {
      account = { id: guid(), displayName: name };
      this.people.set(name, account);
    }
    this.cookie = account.id;
    return account.id;
  }

  /** A household with these people, by name; the first one is its owner. */
  household(name: string, members: readonly string[], roles: Readonly<Record<string, Role>> = {}, kind: PartyKind = 'household'): string {
    const id = guid();
    const cookie = this.cookie;
    this.parties.set(id, { name, kind, members: new Map(members.map((x, i) => [this.signIn(x), roles[x] ?? (i === 0 ? 'owner' : 'member')])) });
    this.cookie = cookie;
    return id;
  }

  /** The same for a business. */
  business(name: string, members: readonly string[], roles: Readonly<Record<string, Role>> = {}): string {
    return this.household(name, members, roles, 'business');
  }

  /** An open invitation by an owner of the household; gives its token. */
  invite(partyId: string, role: Role = 'member'): string {
    const [invitedBy] = [...(this.parties.get(partyId) as FakeParty).members].find(([, role]) => role === 'owner') as [string, Role];
    return this.newInvitation(partyId, invitedBy, role).token;
  }

  /** The members of a household, by name. */
  members(partyId: string): Readonly<Record<string, Role>> {
    const { members } = this.party(partyId) as Party;
    return Object.fromEntries(members.map((x) => [x.displayName, x.role]));
  }

  /** What another device does: gives this person, by name, a role, or takes them out for null. */
  setMember(partyId: string, name: string, role: Role | null): void {
    const { members } = this.parties.get(partyId) as FakeParty;
    const id = this.accountId(name);
    if (role === null) {
      members.delete(id);
    } else {
      members.set(id, role);
    }
  }

  /** The file is ready, or could not be made for null. */
  finishExport(partyId: string, bytes: number | null, expiresAt = new Date(Date.now() + 86_400_000).toISOString()): void {
    this.exports.set(partyId, bytes === null ? { status: 'failed' } : { status: 'ready', bytes, expiresAt });
  }

  openInvitations(): readonly string[] {
    return [...this.invitations.keys()];
  }

  /** A list of the household on the server; only its members may open it unless told otherwise. */
  list(listId: string, partyId: string, names: readonly string[] = [], part: Partial<HouseholdDocument> = {}): void {
    this.checkme.seed(listId, names);
    this.register(partyId, { id: listId, kind: 'list', name: 'Groceries', access: 'members', feedsInventory: false, ended: false, ...part });
  }

  /** The same for a store (shop). */
  store(storeId: string, partyId: string, name: string, part: Partial<HouseholdDocument> = {}): void {
    this.checkme.seedStore(storeId, name);
    this.register(partyId, { id: storeId, kind: 'store', name, access: 'members', feedsInventory: false, ended: false, ...part });
  }

  /** A list or a store as its household has it; undefined for none. */
  document(id: string): HouseholdDocument | undefined {
    return this.documents.get(id)?.document;
  }

  /** What another member does. */
  changeDocument(id: string, part: Partial<HouseholdDocument>): void {
    const found = this.documents.get(id) as FakeDocument;
    found.document = { ...found.document, ...part };
  }

  documentsOf(partyId: string): readonly HouseholdDocument[] {
    return [...this.documents.values()].filter((x) => x.partyId === partyId).map((x) => x.document);
  }

  private register(partyId: string, document: HouseholdDocument): void {
    this.documents.set(document.id, { partyId, document });
  }

  /** Something in the household's stock, with one movement by this person (by name), a job (null), or someone unknown. */
  inStock(partyId: string, name: string, amount: number, by: string | null = null): void {
    const stock = this.stock.get(partyId) ?? [];
    const item = { id: stock.length + 1, name, amount };
    const movement = this.movement(item, amount, 'intake', by === null ? null : (this.people.get(by)?.id ?? by));
    this.stock.set(partyId, [...stock, { item, movements: [movement] }]);
  }

  private movement(item: FakeStock['item'], quantity: number, reason: StockMovement['reason'], memberId: string | null): StockMovement {
    return {
      ...{ id: Number(guid().slice(-6)), itemId: item.id, delta: quantity, enteredQuantity: quantity, enteredUnit: 'pcs', reason, note: null },
      ...{ sourceRef: null, createdAt: '2026-12-27T08:00:00Z', amountAfter: item.amount, memberId },
    };
  }

  accountId(name: string): string {
    return (this.people.get(name) as Account).id;
  }

  hasAccount(accountId: string): boolean {
    return [...this.people.values()].some((account) => account.id === accountId);
  }

  /** Changing calls about lists and stores that got through, and in whose name. */
  writes(): readonly { readonly path: string; readonly by: string | null }[] {
    return this.calls.filter(({ method, path }) => method === 'POST' && path.startsWith('/api/v2/'));
  }

  readonly fetch = async (request: Request): Promise<Response> => {
    if (!this.checkme.online) {
      throw new TypeError('Failed to fetch');
    }
    const { pathname } = new URL(request.url);
    const by = this.cookie;
    this.calls.push({ method: request.method, path: pathname, by });
    this.keysSent.push(...['X-Api-Key', 'X-Admin-Key'].flatMap((name) => request.headers.get(name) ?? []));
    if (this.accounts === 'on' && pathname.startsWith('/parties/')) {
      const answer = await this.answerInventory(request, pathname, by);
      await this.slowStock.get(pathname.split('/')[2]);
      return answer;
    }
    if (!pathname.startsWith('/accounts/')) {
      const refusal = this.accounts === 'on' ? await this.gate(request, pathname, by) : null;
      return refusal ?? this.checkme.fetch(request);
    }
    if (this.accounts !== 'on') {
      return this.accounts === 'missing'
        ? new Response(null, { status: 404 })
        : new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (this.silent) {
      return new Promise(() => {});
    }
    const path = pathname.slice('/accounts/v1'.length);
    const text = await request.text();
    const answer = this.answer(request.method, path, by, text === '' ? {} : (JSON.parse(text) as Record<string, string>));
    const call = `${request.method} ${path}`;
    if (typeof this.loseAnswerTo === 'string' ? this.loseAnswerTo === call : this.loseAnswerTo?.test(call)) {
      this.loseAnswerTo = null;
      throw new TypeError('Failed to fetch');
    }
    if (path === '/me' && request.method === 'GET') {
      await this.slowMe;
    }
    return answer;
  };

  /** The gateway's checks, and as much of InventoryService as the screens need to show the stock. */
  private async answerInventory(request: Request, path: string, by: string | null): Promise<Response> {
    const [, partyId, call] = /^\/parties\/([^/]+)\/inventory\/api\/(.+)$/.exec(path) ?? [];
    if (!this.hasInventory || call === undefined) {
      return new Response(null, { status: 404 });
    }
    if (by === null) {
      return problem(401, 'signed_out');
    }
    const role = this.parties.get(partyId)?.members.get(by);
    if (role === undefined) {
      return problem(404, 'not_found');
    }
    const counter = this.counters.get(partyId);
    if (counter !== undefined) {
      return answerCounter(counter, request, call, role === 'staff', by, this.forgetsToHidePrices);
    }
    if (role === 'staff') {
      return problem(403, 'owner_or_member_only');
    }
    if (call.startsWith('recognition/')) {
      return this.answerRecognition(request, call, partyId, role);
    }
    if (call === 'recognition') {
      const seen = this.receipts.get(partyId);
      if (seen !== undefined) {
        const { inPhoto: items, receipt } = seen;
        return json(200, { kind: 'receipt', items, candidates: null, receipt });
      }
      const refusal = this.recognition.get(partyId)?.refusal ?? null;
      return refusal === null ? json(200, { items: [], candidates: [] }) : problem(429, refusal);
    }
    const dated = this.dated.get(partyId);
    if (dated !== undefined && /^(Items|expiring|forecast)\b/.test(call)) {
      return answerDated(dated, request, call);
    }
    if (/^(expiring|forecast)\b/.test(call)) {
      return new Response(null, { status: 404 });
    }
    const stock = this.stock.get(partyId) ?? [];
    const toItem = ({ item }: FakeStock): unknown => ({ ...item, baseUnit: 'pcs', allowedUnits: ['pcs'], locations: [] });
    const [, id, rest] = /^Items\/([^/]+)(?:\/(.+))?$/.exec(call) ?? [];
    if (call === 'Items') {
      return json(200, stock.map(toItem));
    }
    if (call === 'capabilities') {
      const { recognition, modes, pictures, allowance } = this.recognition.get(partyId)?.capabilities ?? { recognition: stock.length > 0, modes: [], pictures: false, allowance: null };
      const recognitionAllowance = allowance === null ? {} : { recognitionAllowance: { plan: allowance.plan, unlimited: allowance.limit === null, ...allowance.limit } };
      return json(200, { productLookup: false, recognition, recognitionModes: modes, recognitionPictures: pictures, ...recognitionAllowance });
    }
    if (call.startsWith('insights/')) {
      return this.answerInsights(request, call, partyId);
    }
    if (call.startsWith('receipts')) {
      return this.answerReceipts(request, call, partyId, by);
    }
    if (call.startsWith('sales')) {
      return this.answerSales(request, call, partyId, by);
    }
    const found = stock.find(({ item }) => (id === 'by-barcode' ? item.name === this.barcodes.get(rest) : String(item.id) === id));
    if (id === undefined) {
      return json(200, []); // intake, locations, proposals, recipes, suggestions: none
    }
    if (found === undefined) {
      return json(404, { title: 'Item not found.', status: 404 });
    }
    if (rest !== 'movements') {
      return json(200, toItem(found));
    }
    if (request.method === 'POST') {
      const { quantity, reason } = (await request.json()) as Pick<StockMovement, 'reason'> & { readonly quantity: number };
      found.item.amount += quantity;
      found.movements.push(this.movement(found.item, quantity, reason, by));
      return json(200, found.movements.at(-1));
    }
    return json(200, found.movements);
  }

  /** Any member may do all of it. A household without a basket has nothing in it, and has it switched off. */
  private async answerInsights(request: Request, call: string, partyId: string): Promise<Response> {
    const basket = this.baskets.get(partyId);
    if (request.method === 'GET') {
      return call === 'insights/settings'
        ? json(200, { enabled: basket?.enabled === true })
        : json(200, basket?.toJson(Number(new URL(request.url).searchParams.get('weeks'))) ?? { weeks: [], weeksWithPurchases: 0, unsorted: [] });
    }
    const { enabled, groups = [] } = (await request.json()) as { readonly enabled?: boolean; readonly groups?: readonly { name: string; group: FoodGroup }[] };
    if (basket !== undefined && enabled !== undefined) {
      basket.enabled = enabled;
    }
    groups.forEach(({ name, group }) => basket?.sort(name, group));
    return new Response(null, { status: 204 });
  }

  /** Receipts, for a household that has them: whoever is signed in saved them. */
  private async answerReceipts(request: Request, call: string, partyId: string, by: string): Promise<Response> {
    const api = this.receipts.get(partyId);
    if (api === undefined) {
      return new Response(null, { status: 404 });
    }
    const id = Number(call.split('/')[1]);
    const result =
      request.method === 'POST'
        ? await api.createReceipt((await request.json()) as ReceiptRequest, request.headers.get('Idempotency-Key') ?? '')
        : request.method === 'DELETE'
          ? await api.deleteReceipt(id)
          : await (Number.isNaN(id) ? api.findReceipts() : api.getReceipt(id));
    if (!result.ok) {
      return result.status === 0 ? Response.error() : json(result.status, { ...result, ok: undefined });
    }
    api.receipts = api.receipts?.map((x) => ({ ...x, memberId: x.memberId ?? by }));
    return request.method === 'DELETE' ? new Response(null, { status: 204 }) : json(200, { ...(result.value ?? {}), memberId: api.receipts?.find((x) => x.id === result.value?.id)?.memberId });
  }

  /** Sales from stock: whoever is signed in made them. */
  private async answerSales(request: Request, call: string, partyId: string, by: string): Promise<Response> {
    const sales = this.sales.get(partyId) ?? [];
    const move = (sale: FakeSale, direction: 1 | -1): void => {
      for (const { itemId, quantity } of sale.items) {
        const found = this.stock.get(partyId)?.find(({ item }) => item.id === itemId);
        if (found !== undefined) {
          found.item.amount += direction * quantity;
        }
      }
    };
    const toSale = ({ items, ...sale }: FakeSale): unknown => ({
      ...{ ...sale, createdAt: '2026-12-30T08:00:00Z', missing: [] },
      items: items.map((line) => {
        const itemName = this.stock.get(partyId)?.find(({ item }) => item.id === line.itemId)?.item.name;
        return { ...line, unit: 'pcs', itemName, recipeId: null, lines: [{ ...line, unit: 'pcs', baseUnit: 'pcs', taken: line.quantity, missing: 0 }] };
      }),
    });
    if (request.method === 'GET') {
      return json(200, sales.map(toSale));
    }
    const undone = sales.find(({ id }) => call === `sales/${id}/undo`);
    if (undone !== undefined) {
      if (undone.undoneAt === null) {
        Object.assign(undone, { undoneAt: '2026-12-30T09:00:00Z', undoneByMemberId: by });
        move(undone, 1);
      }
      return json(200, toSale(undone));
    }
    const { items } = (await request.json()) as Pick<FakeSale, 'items'>;
    const sale: FakeSale = { id: sales.length + 1, items, memberId: by, undoneAt: null, undoneByMemberId: null };
    move(sale, -1);
    this.sales.set(partyId, [sale, ...sales]);
    return json(201, toSale(sale));
  }

  /** Settings and usage as InventoryService passes them on: for the owners of the household, without an admin key. */
  private async answerRecognition(request: Request, call: string, partyId: string, role: Role): Promise<Response> {
    const service = this.recognition.get(partyId);
    if (service === undefined) {
      return problem(501, 'no_engine');
    }
    if (role !== 'owner') {
      return problem(403, 'owner_only');
    }
    const answer = <T>(result: InventoryResult<T>, body?: (value: T) => unknown): Response => {
      if (!result.ok) {
        const { status, code, title, detail } = result;
        return status === 0 ? Response.error() : json(status, { status, code, title, detail });
      }
      return body === undefined ? new Response(null, { status: 204 }) : json(200, body(result.value));
    };
    const admin = service.admin(service.adminKey);
    const [, engine, action] = /^recognition\/settings\/engines\/([^/]+)\/(key|test)$/.exec(call) ?? [];
    switch (`${request.method} ${action ?? call}`) {
      case 'GET recognition/settings':
        return answer(await admin.getSettings(), ({ engines, ...rest }) => ({
          ...rest,
          engines: engines.map(({ key, ...x }) => ({
            ...x,
            key: key === null ? null : { last4: key.last4, setAt: key.setAt, source: key.isConfigured ? 'configuration' : 'settings' },
          })),
        }));
      case 'PUT recognition/settings': {
        const { modes, monthlyPhotoLimit = null, monthlyCostLimit = null, usesKey } = (await request.json()) as Partial<RecognitionChoices>;
        const all = { item: null, receipt: null, cart: null, shelf: null, ...modes };
        return answer(await admin.saveChoices({ modes: all, monthlyPhotoLimit, monthlyCostLimit, ...(usesKey !== undefined && { usesKey }) }));
      }
      case 'GET recognition/usage':
        return answer(await admin.getUsage(), (usage) => usage);
      case 'PUT key':
        return answer(await admin.setKey(engine, ((await request.json()) as { readonly key: string }).key));
      case 'DELETE key':
        return answer(await admin.removeKey(engine));
      case 'POST test':
        return answer(await admin.test(engine), (test) => test);
      default:
        return problem(404, 'not_found');
    }
  }

  private async gate(request: Request, path: string, by: string | null): Promise<Response | null> {
    const id = path.split('/')[4];
    if (id === undefined) {
      const { id: made } = (await request.clone().json()) as { readonly id: string };
      const known = this.documents.get(made);
      const isMine = known !== undefined && by !== null && !known.document.ended && this.opensDocuments(known.partyId, by);
      return by === null ? problem(401, 'signed_out') : isMine ? null : problem(403, 'not_registered');
    }
    const known = this.documents.get(id);
    if (known === undefined) {
      return null;
    }
    if (known.document.ended) {
      return problem(404, 'not_found');
    }
    if (known.document.access === 'link') {
      return null;
    }
    return by === null ? problem(401, 'signed_out') : this.opensDocuments(known.partyId, by) ? null : problem(404, 'not_found');
  }

  /** Staff reach nothing of the lists and stores. */
  private opensDocuments(partyId: string, by: string): boolean {
    return ['owner', 'member'].includes(this.parties.get(partyId)?.members.get(by) ?? '');
  }

  private answer(method: string, path: string, by: string | null, body: Readonly<Record<string, string>>): Response {
    const call = `${method} ${path}`;
    const refusal = this.refusing?.call.test(call) ? this.refusing : this.refusals.get(call);
    if (refusal !== undefined) {
      return problem(refusal.status, refusal.code, refusal.retryAfter);
    }
    if (call === 'GET /providers') {
      return json(200, [{ name: 'test', displayName: 'Test sign-in' }]);
    }
    if (call === 'POST /signout') {
      this.cookie = null;
      return new Response(null, { status: 204 });
    }
    const account = [...this.people.values()].find((x) => x.id === by);
    if (account === undefined) {
      return problem(401, 'signed_out');
    }
    switch (call) {
      case 'GET /me':
        return json(200, this.me(account));
      case 'PATCH /me':
        account.displayName = body.displayName;
        return json(200, this.me(account));
      case 'DELETE /me':
        return this.deleteAccount(account);
      case 'POST /parties':
        if (!this.parties.has(body.id)) {
          this.parties.set(body.id, { name: body.name, kind: (body.kind as PartyKind | undefined) ?? 'household', members: new Map([[account.id, 'owner']]) });
        }
        return json(201, this.party(body.id));
    }
    if (method === 'POST' && path.startsWith('/invitations/')) {
      return this.answerInvitation(path, account.id, body.token);
    }
    const [, id, part, target] = /^\/parties\/([^/]+)(?:\/(members|invitations|documents|export)(?:\/([^/]+))?)?$/.exec(path) ?? [];
    const role = this.parties.get(id ?? '')?.members.get(account.id);
    if (id === undefined || role === undefined) {
      return problem(404, 'not_found');
    }
    if (part === undefined) {
      return method === 'GET' ? json(200, this.party(id)) : problem(404, 'not_found');
    }
    if (part === 'export') {
      return role === 'owner' ? this.answerExport(method, id, target) : problem(403, 'owner_only');
    }
    if (role === 'staff' && part !== 'members') {
      return problem(403, 'owner_or_member_only');
    }
    if (part === 'documents') {
      return this.answerDocument(method, id, target, body as unknown as Omit<HouseholdDocument, 'id' | 'ended'>);
    }
    if (role !== 'owner' && !(method === 'DELETE' && target === account.id)) {
      return problem(403, 'owner_only');
    }
    return part === 'members' ? this.changeMember(method, id, target, account.id, body.role as Role) : this.ownInvitations(method, id, target, account.id, body.role as Role | undefined);
  }

  private answerExport(method: string, partyId: string, target: string | undefined): Response {
    if (target === 'size') {
      return json(200, this.exportSize);
    }
    if (method === 'POST' && this.exports.get(partyId)?.status !== 'running') {
      this.exports.set(partyId, { status: 'running' });
    }
    const found = this.exports.get(partyId);
    return found === undefined ? problem(404, 'not_found') : json(method === 'POST' ? 202 : 200, found);
  }

  private answerDocument(method: string, partyId: string, id: string | undefined, body: Omit<HouseholdDocument, 'id' | 'ended'>): Response {
    if (id === undefined) {
      return json(200, this.documentsOf(partyId));
    }
    const known = this.documents.get(id);
    if (method === 'DELETE') {
      if (known?.partyId !== partyId) {
        return problem(404, 'not_found');
      }
      this.changeDocument(id, { ended: true });
      return new Response(null, { status: 204 });
    }
    if (known !== undefined && known.partyId !== partyId) {
      return problem(409, 'other_party');
    }
    if (known?.document.ended !== true) {
      this.register(partyId, { ...body, id, ended: false });
    }
    return json(known === undefined ? 201 : 200, this.document(id));
  }

  private changeMember(method: string, partyId: string, target: string, by: string, role: Role): Response {
    const { members } = this.parties.get(partyId) as FakeParty;
    if (!members.has(target)) {
      return problem(404, 'not_found');
    }
    if (role === 'staff' && this.parties.get(partyId)?.kind !== 'business') {
      return problem(409, 'not_a_business');
    }
    const isOwnerAfter = method === 'PATCH' && role === 'owner';
    if (!isOwnerAfter && ![...members].some(([id, x]) => id !== target && x === 'owner')) {
      return problem(409, 'last_owner');
    }
    if (method === 'PATCH') {
      members.set(target, role);
      return json(200, this.party(partyId));
    }
    members.delete(target);
    if (target !== by) {
      this.withdrawAll(partyId);
    }
    return new Response(null, { status: 204 });
  }

  private ownInvitations(method: string, partyId: string, target: string | undefined, by: string, role: Role = 'member'): Response {
    const ofParty = [...this.invitations].filter(([, x]) => x.partyId === partyId);
    if (method === 'GET') {
      return json(200, ofParty.map(([, { id, role: as, expiresAt, usesLeft }]) => ({ id, role: as, expiresAt, usesLeft })));
    }
    if (method === 'POST') {
      if (role === 'staff' && this.parties.get(partyId)?.kind !== 'business') {
        return problem(409, 'not_a_business');
      }
      const { token, id, expiresAt, usesLeft } = this.newInvitation(partyId, by, role);
      return json(201, { id, role, expiresAt, usesLeft, token });
    }
    const token = ofParty.find(([, x]) => x.id === target)?.[0];
    return token !== undefined && this.invitations.delete(token) ? new Response(null, { status: 204 }) : problem(404, 'not_found');
  }

  private newInvitation(partyId: string, invitedBy: string, role: Role): FakeInvitation & { readonly token: string } {
    const id = guid();
    const token = `tok-_${id.replaceAll('-', '')}`;
    const invitation = { partyId, invitedBy, id, role, expiresAt: '2027-01-03T10:00:00.000Z', usesLeft: 20 };
    this.invitations.set(token, invitation);
    return { ...invitation, token };
  }

  private withdrawAll(partyId: string): void {
    for (const [token, invitation] of this.invitations) {
      if (invitation.partyId === partyId) {
        this.invitations.delete(token);
      }
    }
  }

  private answerInvitation(path: string, accountId: string, token: string): Response {
    const invitation = this.invitations.get(token);
    const party = this.parties.get(invitation?.partyId ?? '');
    if (invitation === undefined || party === undefined) {
      return problem(404, 'invitation_invalid');
    }
    if (path === '/invitations/look') {
      return json(200, { partyName: party.name, partyKind: party.kind, role: invitation.role, invitedBy: this.nameOf(invitation.invitedBy) });
    }
    if (!party.members.has(accountId)) {
      invitation.usesLeft -= 1;
      party.members.set(accountId, invitation.role);
    }
    return json(200, this.party(invitation.partyId));
  }

  private nameOf(accountId: string): string | undefined {
    return [...this.people.values()].find((x) => x.id === accountId)?.displayName;
  }

  private deleteAccount(account: Account): Response {
    const mine = [...this.parties.entries()].filter(([, { members }]) => members.has(account.id));
    const owners = (party: FakeParty): string[] => [...party.members].filter(([, role]) => role === 'owner').map(([id]) => id);
    if (mine.some(([, party]) => party.members.size > 1 && owners(party).join() === account.id)) {
      return problem(409, 'last_owner');
    }
    for (const [id, party] of mine) {
      party.members.delete(account.id);
      if (party.members.size === 0) {
        this.parties.delete(id);
      }
    }
    for (const [subject, { id }] of this.people) {
      if (id === account.id) {
        this.people.delete(subject);
      }
    }
    this.cookie = null;
    return new Response(null, { status: 204 });
  }

  private me({ id, displayName }: Account): Me {
    const parties = [...this.parties].flatMap(([partyId, { name, kind, members }]): Household[] => {
      const role = members.get(id);
      return role === undefined ? [] : [{ id: partyId, name, kind, role }];
    });
    return { id, displayName, parties };
  }

  private party(id: string): unknown {
    const { name, kind, members } = this.parties.get(id) as FakeParty;
    return { id, name, kind, plan: 'free', members: [...members].map(([accountId, role]) => ({ accountId, displayName: this.nameOf(accountId), role })) };
  }
}

/** What the portal for businesses asks for, as InventoryService sends it: to staff without prices and costs. */
async function answerCounter(api: FakeInventoryApi, request: Request, call: string, isStaff: boolean, by: string, isLeaking: boolean): Promise<Response> {
  const send = <T>(result: InventoryResult<T>, toJson: (value: T) => unknown = (value) => value): Response =>
    result.ok ? json(200, toJson(result.value)) : result.status === 0 ? Response.error() : json(result.status, { ...result, ok: undefined });
  const hidesPrices = isStaff && !isLeaking;
  const toItem = ({ barcodes = [], sellingPrice, ...item }: StockItem): unknown => ({
    ...item,
    barcodes: barcodes.map((code) => ({ code })),
    ...(!hidesPrices && { sellingPrice }),
  });
  const toSale = ({ items, missing, ...sale }: Sale): unknown => ({
    ...sale,
    items: items.map(({ name, ...item }) => ({ ...item, itemName: name })),
    missing: missing.map(({ unit, ...line }) => ({ ...line, baseUnit: unit })),
  });
  const toBatch = ({ cost, ...batch }: Batch): unknown => ({ ...batch, ...(!hidesPrices && { cost }) });
  const isOpenToStaff = request.method === 'GET' ? /^(?:Items|recipes|sales|batches|Locations|intake)$|^Items\/(?:\d+|by-barcode\/.+)$|^recipes\/\d+$/ : /^intake\/\d+\/assign$|^(?:sales|batches)(?:\/\d+\/undo)?$|^Items\/\d+\/(?:movements|discard)$/;
  if (isStaff && !isOpenToStaff.test(call)) {
    return problem(403, 'owner_or_member_only');
  }
  const ofPage = (await answerDay(api, request, call)) ?? (await answerStock(api, request, call, toItem));
  if (ofPage !== null) {
    return ofPage;
  }
  const key = request.headers.get('Idempotency-Key') ?? '';
  const [, id = '', rest] = /^[A-Za-z]+\/([^/]+)(?:\/(.+))?$/.exec(call) ?? [];
  if (request.method === 'POST') {
    if (rest === 'undo') {
      return call.startsWith('sales/') ? send(await api.undoSale(Number(id)), toSale) : send(await api.undoBatch(Number(id)), toBatch);
    }
    const body: unknown = await request.json();
    const before = new Set<unknown>([...api.sales, ...api.batches]);
    if (call !== 'sales' && call !== 'batches') {
      return send(await api.recordMovement(Number(id), body as MovementRequest, key));
    }
    const answer = call === 'sales' ? send(await api.createSale(body as SaleRequest, key), toSale) : send(await api.createBatch(body as BatchRequest, key), toBatch);
    // As the gateway says it: whoever is signed in.
    api.sales = api.sales.map((x) => (x.memberId === null && !before.has(x) ? { ...x, memberId: by } : x));
    api.batches = api.batches.map((x) => (x.memberId === null && !before.has(x) ? { ...x, memberId: by } : x));
    return answer;
  }
  switch (call) {
    case 'Items':
      return send(await api.getItems(), (items) => items.map(toItem));
    case 'recipes':
      return send(await api.getRecipes(), (recipes) => recipes.map(({ otherCost, ...recipe }) => ({ ...recipe, ...(!hidesPrices && { otherCost }) })));
    case 'sales':
      return send(await api.getSales(), (sales) => sales.map(toSale));
    case 'batches':
      return send(await api.getBatches(), (batches) => batches.map(toBatch));
    default:
      return id === 'by-barcode' ? send(await api.getItemByBarcode(rest), toItem) : rest === 'movements' ? send(await api.getMovements(Number(id))) : new Response(null, { status: 404 });
  }
}

/** Items, their movements, what expires soon and what runs out, as InventoryService sends them. */
async function answerDated(api: FakeInventoryApi, request: Request, call: string): Promise<Response> {
  const [, id, rest] = /^Items\/(\d+)\/(.+)$/.exec(call) ?? [];
  const send = <T>(result: InventoryResult<T>): Response =>
    result.ok ? json(200, result.value) : result.status === 0 ? Response.error() : json(result.status, { ...result, ok: undefined });
  if (call.startsWith('forecast')) {
    if (request.method === 'GET') {
      return send(await api.getForecast());
    }
    const { itemId = 0, answer = 'enough', until = null } = (await request.json().catch(() => ({}))) as { itemId?: number; answer?: StockAnswer; until?: string | null };
    const [, name, choice] = /^forecast\/([^/]+)\/(snooze|off)$/.exec(call) ?? [];
    const key = decodeURIComponent(name ?? '');
    const result = await (choice === 'snooze' ? api.snoozeForecast(key, until) : choice === 'off' ? api.switchOffForecast(key) : api.answerForecastQuestion(itemId, answer));
    return result.ok ? new Response(null, { status: 204 }) : send(result);
  }
  if (request.method === 'POST') {
    const body: unknown = await request.json();
    const key = request.headers.get('Idempotency-Key') ?? '';
    return send(await (rest === 'discard' ? api.discard(Number(id), body as DiscardRequest, key) : api.recordMovement(Number(id), body as MovementRequest, key)));
  }
  return send<unknown>(await (call.startsWith('expiring') ? api.getExpiring() : rest === 'movements' ? api.getMovements(Number(id)) : api.getItems()));
}
