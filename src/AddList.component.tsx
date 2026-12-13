import { useState } from 'react';
import CloseRounded from '@mui/icons-material/CloseRounded';
import DoneRounded from '@mui/icons-material/DoneRounded';
import type { AddListState } from './AddListState';

export function AddListComponent({ value, onAccept, onCancel }: AddListState) {
  const [listId, setListId] = useState(value);
  return (
    <span className="edititem">
      <input
        className="edititem__input"
        id="edit-value-box"
        type="text"
        aria-label="List ID"
        value={listId}
        onChange={(e) => setListId(e.currentTarget.value)}
      />
      <div className="edititem__buttons__row">
        <span className="edititem__button" aria-label="Open list" onClick={() => onAccept(listId)}>
          <DoneRounded />
        </span>
        <span className="edititem__button" aria-label="Cancel" onClick={onCancel}>
          <CloseRounded />
        </span>
      </div>
    </span>
  );
}
