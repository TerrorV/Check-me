import { Component } from 'react';
import { SearchField } from './SearchField';
import { ListComponent } from './List.component';
import type { MainState } from './MainState';
import { EditItemComponent } from './EditItem.component';
import MainControls from './MainControls.component';
import { AddListComponent } from './AddList.component';
import { PersistenceService } from './services/PersistenceService';
import { LocalStorageRepo } from './dal/LocalStorageRepo';
import { V1Client, type CheckList } from './dal/v1Client';
import { apiBase } from './config';

export interface MainProps {
  /** Injected in tests; the app builds one against VITE_API_BASE. */
  service?: PersistenceService;
}

export class MainComponent extends Component<MainProps, MainState> {
  private eventSource: EventSource | null = null;
  private readonly persistenceService: PersistenceService;

  constructor(props: MainProps) {
    super(props);
    this.persistenceService =
      props.service ?? new PersistenceService(new V1Client(apiBase), new LocalStorageRepo());
    this.state = {
      isDoneVisible: true,
      currentValue: '',
      listId: '',
      showOpenList: false,
      outstanding: [],
      done: [],
    };
  }

  async componentDidMount(): Promise<void> {
    const list = await this.persistenceService.InitList();
    this.setList(list);
    this.subscribe(list.id);
  }

  componentWillUnmount(): void {
    this.eventSource?.close();
  }

  private subscribe(listId: string): void {
    if (typeof EventSource === 'undefined' || listId === '') {
      return;
    }
    this.eventSource?.close();
    this.eventSource = this.persistenceService.SubscribeToList(listId, this.handleMessage, this.handleError);
  }

  private handleMessage = (message: MessageEvent<string>): void => {
    if (message.data === 'ping') {
      return;
    }
    this.setList(JSON.parse(message.data) as CheckList);
  };

  private handleError = (error: unknown): void => {
    console.log(error);
  };

  private setList(list: CheckList): void {
    this.setState({ outstanding: [...(list.outstanding ?? [])], done: [...(list.done ?? [])], listId: list.id });
  }

  private async reloadFromStore(): Promise<void> {
    this.setList(await this.persistenceService.GetCurrentList());
  }

  private addItem = async (value: string): Promise<void> => {
    await this.persistenceService.MoveToOutstanding(value, this.state.listId);
    await this.reloadFromStore();
  };

  private markDone = async (value: string): Promise<void> => {
    this.persistenceService.MoveToDone(value, this.state.listId);
    await this.reloadFromStore();
  };

  private updateItem = async (oldValue: string, newValue: string): Promise<void> => {
    this.persistenceService.EditItem(oldValue, newValue, this.state.listId);
    await this.reloadFromStore();
    this.cancelEdit();
  };

  private deleteItem = async (value: string): Promise<void> => {
    this.persistenceService.DeleteItem(value, this.state.listId);
    await this.reloadFromStore();
    this.cancelEdit();
  };

  private refreshList = async (): Promise<void> => {
    try {
      this.setList(await this.persistenceService.GetList(this.state.listId));
    } catch (error) {
      this.handleError(error);
    }
  };

  private loadRemoteList = async (listId: string): Promise<void> => {
    if (listId === '') {
      return;
    }
    this.setState({ showOpenList: false });
    await this.persistenceService.GetList(listId);
    await this.reloadFromStore();
    this.subscribe(listId);
  };

  private startNewList = async (): Promise<void> => {
    await this.persistenceService.CreateNewList({ outstanding: [], done: [], id: '', timestamp: new Date() });
    await this.reloadFromStore();
  };

  private editItem = (value: string): void => this.setState({ currentValue: value });
  private cancelEdit = (): void => this.setState({ currentValue: '' });
  private searchOpened = (): void => this.setState({ isDoneVisible: false });
  private searchClosed = (): void => this.setState({ isDoneVisible: true });
  private showOpenList = (): void => this.setState({ showOpenList: true });
  private hideOpenList = (): void => this.setState({ showOpenList: false });

  render() {
    const { showOpenList, currentValue, outstanding, done, isDoneVisible, listId } = this.state;
    return (
      <div className="main">
        {showOpenList && (
          <AddListComponent onAccept={this.loadRemoteList} onCancel={this.hideOpenList} value={listId} />
        )}
        {currentValue !== '' && !showOpenList && (
          <EditItemComponent
            value={currentValue}
            onCancel={this.cancelEdit}
            onDelete={() => this.deleteItem(currentValue)}
            onUpdate={(newValue) => this.updateItem(currentValue, newValue)}
          />
        )}
        {currentValue === '' && !showOpenList && (
          <span className="main__display_section">
            <span className="main__outstanding">
              <ListComponent reverse={false} onSelect={this.markDone} onEdit={this.editItem} listItems={outstanding} />
            </span>
            <div>
              <SearchField
                listItems={done}
                onSelect={this.addItem}
                onClose={this.searchClosed}
                onOpen={this.searchOpened}
              />
            </div>
            <span className="main__done">
              {isDoneVisible && (
                <ListComponent reverse={true} onSelect={this.addItem} onEdit={this.editItem} listItems={done} />
              )}
            </span>
          </span>
        )}
        {!showOpenList && (
          <MainControls
            onAddExisting={this.showOpenList}
            onDelete={this.startNewList}
            onNew={() => {}}
            onSync={this.refreshList}
          />
        )}
      </div>
    );
  }
}
