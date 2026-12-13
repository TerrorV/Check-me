import { ItemState, type CheckList, type V1Client } from '../dal/v1Client';
import type { LocalStorageRepo } from '../dal/LocalStorageRepo';

const emptyListId = '00000000-0000-0000-0000-000000000000';

export class PersistenceService {
  private readonly api: V1Client;
  private readonly localRepo: LocalStorageRepo;

  constructor(api: V1Client, localRepo: LocalStorageRepo) {
    this.api = api;
    this.localRepo = localRepo;
  }

  async InitList(): Promise<CheckList> {
    let list: CheckList = { outstanding: [], done: [], id: '', timestamp: new Date() };
    try {
      list = await this.localRepo.GetCurrentList();
    } catch (error) {
      console.log(error);
    }

    if (list.id === '') {
      list = await this.CreateNewList(list);
    } else {
      try {
        this.api.updateList(list.id, list).catch(this.HandleError);
        const remote = await this.api.getList(list.id);
        await this.localRepo.SaveList(remote);
      } catch (error) {
        console.log(error);
      }
    }

    return list;
  }

  async CreateNewList(list: CheckList): Promise<CheckList> {
    try {
      list = await this.api.createList({
        id: emptyListId,
        outstanding: list.outstanding,
        done: list.done,
        timestamp: new Date(),
      });
      await this.localRepo.SaveList(list);
    } catch (error) {
      console.log(error);
      await this.localRepo.SaveList(list);
    }

    return list;
  }

  SubscribeToList(
    listId: string,
    handleMessage: (message: MessageEvent<string>) => void,
    handleError: (event: Event) => void,
  ): EventSource {
    const source = new EventSource(this.api.eventsUrl(listId));
    source.onmessage = handleMessage;
    source.onerror = handleError;
    return source;
  }

  GetCurrentList(): Promise<CheckList> {
    return this.localRepo.GetCurrentList();
  }

  GetList(listId: string): Promise<CheckList> {
    return this.api
      .getList(listId)
      .then((list) => this.localRepo.SaveList(list))
      .catch(() => this.localRepo.GetList(listId));
  }

  MoveToOutstanding(value: string, listId: string): Promise<boolean> {
    this.api.setItemState(listId, value, ItemState.Outstanding).catch((error: unknown) => {
      void this.AddItem(value, listId);
      this.HandleError(error);
    });
    return this.localRepo.MakeOutstanding(value);
  }

  AddItem(value: string, listId: string): Promise<boolean> {
    this.api.addItem(listId, value).catch(this.HandleError);
    return this.localRepo.AddItem(value);
  }

  MoveToDone(value: string, listId: string): void {
    this.api.setItemState(listId, value, ItemState.Done).catch(this.HandleError);
    this.localRepo.MakeDone(value);
  }

  DeleteItem(value: string, listId: string): void {
    this.api.removeItem(listId, value).catch(this.HandleError);
    this.localRepo.DeleteItem(value);
  }

  EditItem(oldValue: string, newValue: string, listId: string): void {
    this.api.editItem(listId, oldValue, newValue).catch(this.HandleError);
    this.localRepo.EditItem(oldValue, newValue);
  }

  HandleError(error: unknown): void {
    console.log(error);
  }
}
