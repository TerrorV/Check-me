// In-memory gateway with accounts (docs/accounts-v1.md in Checkme.API) in front of FakeCheckmeServer: test sign-in,
// sessions, households, and lists that only the members of a household may open.
import type { Household, Me, Role } from '../account/api';
import { FakeCheckmeServer } from './fakeServer';

interface Account {
  readonly id: string;
  displayName: string;
}

interface FakeParty {
  name: string;
  readonly members: Map<string, Role>;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ status, code }), { status, headers: { 'Content-Type': 'application/problem+json' } });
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
  readonly refusals = new Map<string, { readonly status: number; readonly code: string }>();
  /** No call about accounts gets an answer. */
  silent = false;
  /** Answers to `GET /me` wait for this on their way. */
  slowMe: Promise<void> | null = null;
  /** This call is carried out once more, but its answer gets lost. */
  loseAnswerTo: string | null = null;
  private readonly people = new Map<string, Account>();
  private readonly parties = new Map<string, FakeParty>();
  private readonly documents = new Map<string, string>();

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
  household(name: string, members: readonly string[], roles: Readonly<Record<string, Role>> = {}): string {
    const id = guid();
    const cookie = this.cookie;
    this.parties.set(id, { name, members: new Map(members.map((x, i) => [this.signIn(x), roles[x] ?? (i === 0 ? 'owner' : 'member')])) });
    this.cookie = cookie;
    return id;
  }

  /** A list on the server that only the members of the household may open. */
  list(listId: string, partyId: string, names: readonly string[] = []): void {
    this.checkme.seed(listId, names);
    this.documents.set(listId, partyId);
  }

  /** The same for a store (shop). */
  store(storeId: string, partyId: string, name: string): void {
    this.checkme.seedStore(storeId, name);
    this.documents.set(storeId, partyId);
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
    if (this.loseAnswerTo === `${request.method} ${path}`) {
      this.loseAnswerTo = null;
      throw new TypeError('Failed to fetch');
    }
    if (path === '/me' && request.method === 'GET') {
      await this.slowMe;
    }
    return answer;
  };

  private async gate(request: Request, path: string, by: string | null): Promise<Response | null> {
    const id = path.split('/')[4];
    if (id === undefined) {
      const { id: made } = (await request.clone().json()) as { readonly id: string };
      return by === null ? problem(401, 'signed_out') : this.documents.has(made) ? null : problem(403, 'not_registered');
    }
    const party = this.documents.get(id);
    if (party === undefined) {
      return null;
    }
    return by === null ? problem(401, 'signed_out') : this.parties.get(party)?.members.has(by) ? null : problem(404, 'not_found');
  }

  private answer(method: string, path: string, by: string | null, body: Readonly<Record<string, string>>): Response {
    const call = `${method} ${path}`;
    const refusal = this.refusals.get(call);
    if (refusal !== undefined) {
      return problem(refusal.status, refusal.code);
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
          this.parties.set(body.id, { name: body.name, members: new Map([[account.id, 'owner']]) });
        }
        return json(201, this.party(body.id));
    }
    const id = /^GET \/parties\/([^/]+)$/.exec(call)?.[1];
    return id !== undefined && this.parties.get(id)?.members.has(account.id) ? json(200, this.party(id)) : problem(404, 'not_found');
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
    const parties = [...this.parties].flatMap(([partyId, { name, members }]): Household[] => {
      const role = members.get(id);
      return role === undefined ? [] : [{ id: partyId, name, role }];
    });
    return { id, displayName, parties };
  }

  private party(id: string): unknown {
    const { name, members } = this.parties.get(id) as FakeParty;
    const nameOf = (accountId: string) => [...this.people.values()].find((x) => x.id === accountId)?.displayName;
    return { id, name, members: [...members].map(([accountId, role]) => ({ accountId, displayName: nameOf(accountId), role })) };
  }
}
