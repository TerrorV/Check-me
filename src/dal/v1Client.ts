// Minimal hand-written client for the v1 endpoints the current screens use.
// It replaces the generated v1 client and goes away when the screens move to v2 (CM-031, CM-032).
// Never add GET /api/v1/Lists: in production it returns other people's lists.

export interface CheckList {
  id: string;
  outstanding?: string[];
  done?: string[];
  timestamp: Date | string;
}

export const ItemState = { Outstanding: 1, Done: 2 } as const;
export type ItemState = (typeof ItemState)[keyof typeof ItemState];

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} from ${url}`);
    this.status = status;
  }
}

type FetchFn = typeof fetch;

export class V1Client {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;

  constructor(baseUrl: string, fetchFn: FetchFn = (input, init) => fetch(input, init)) {
    this.baseUrl = baseUrl;
    this.fetchFn = fetchFn;
  }

  getList(listId: string): Promise<CheckList> {
    return this.send('GET', `/api/v1/Lists/${enc(listId)}`);
  }

  createList(list: CheckList): Promise<CheckList> {
    return this.send('POST', '/api/v1/Lists', list);
  }

  updateList(listId: string, list: CheckList): Promise<unknown> {
    return this.send('PUT', `/api/v1/Lists/${enc(listId)}`, list);
  }

  addItem(listId: string, item: string): Promise<unknown> {
    return this.send('POST', `/api/v1/lists/${enc(listId)}/items`, item);
  }

  editItem(listId: string, oldItem: string, newItem: string): Promise<unknown> {
    return this.send('PUT', `/api/v1/lists/${enc(listId)}/items/${enc(oldItem)}`, newItem);
  }

  removeItem(listId: string, item: string): Promise<unknown> {
    return this.send('DELETE', `/api/v1/lists/${enc(listId)}/items/${enc(item)}`);
  }

  setItemState(listId: string, item: string, state: ItemState): Promise<unknown> {
    return this.send('PUT', `/api/v1/lists/${enc(listId)}/items/${enc(item)}/state`, state);
  }

  eventsUrl(listId: string): string {
    return `${this.baseUrl}/api/v1/Lists/${enc(listId)}/events`;
  }

  private async send<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = this.baseUrl + path;
    const response = await this.fetchFn(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      throw new HttpError(response.status, url);
    }
    const text = await response.text();
    return (text === '' ? undefined : JSON.parse(text)) as T;
  }
}

function enc(value: string): string {
  return encodeURIComponent(value);
}
