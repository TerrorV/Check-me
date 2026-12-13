import type { CheckList } from './v1Client';

const storageKey = 'list';

export class LocalStorageRepo {
  private list: CheckList;

  constructor() {
    const empty: CheckList = { outstanding: [], done: [], id: '', timestamp: new Date() };
    const stored = localStorage.getItem(storageKey);
    this.list = stored === null ? empty : (JSON.parse(stored) as CheckList);
  }

  GetCurrentList(): Promise<CheckList> {
    return this.GetList(this.list.id);
  }

  MakeDone(value: string): void {
    if (!this.list.done?.includes(value) && this.list.outstanding?.includes(value)) {
      this.list.done?.push(value);
      this.list.outstanding.splice(this.list.outstanding.indexOf(value), 1);
    }
    this.PersistState();
  }

  async MakeOutstanding(value: string): Promise<boolean> {
    const isOk = (!this.list.outstanding?.includes(value) && this.list.done?.includes(value)) ?? false;
    if (!this.list.outstanding?.includes(value)) {
      this.list.outstanding?.push(value);
    }
    if (this.list.done?.includes(value)) {
      this.list.done.splice(this.list.done.indexOf(value), 1);
    }
    this.PersistState();
    return isOk;
  }

  EditItem(oldValue: string, newValue: string): void {
    if (this.list.outstanding?.includes(oldValue)) {
      this.list.outstanding[this.list.outstanding.indexOf(oldValue)] = newValue;
    } else if (this.list.done?.includes(oldValue)) {
      this.list.done[this.list.done.indexOf(oldValue)] = newValue;
    }
    this.PersistState();
  }

  DeleteItem(value: string): void {
    if (this.list.done?.includes(value)) {
      this.list.done.splice(this.list.done.indexOf(value), 1);
    } else if (this.list.outstanding?.includes(value)) {
      this.list.outstanding.splice(this.list.outstanding.indexOf(value), 1);
    }
    this.PersistState();
  }

  async AddItem(value: string): Promise<boolean> {
    let isOk = false;
    if (!this.list.outstanding?.includes(value)) {
      this.list.outstanding?.push(value);
      isOk = true;
    }
    if (this.list.done?.includes(value)) {
      this.list.done.splice(this.list.done.indexOf(value), 1);
    }
    this.PersistState();
    return isOk;
  }

  async GetList(listId: string): Promise<CheckList> {
    if (listId !== this.list.id) {
      throw new Error('List not found. Current list:' + this.list.id + '. Expected list: ' + listId);
    }
    return this.list;
  }

  async SaveList(list: CheckList): Promise<CheckList> {
    this.list = list;
    this.PersistState();
    return this.list;
  }

  PersistState(): void {
    this.list.timestamp = new Date();
    localStorage.setItem(storageKey, JSON.stringify(this.list));
  }
}
