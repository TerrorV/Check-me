import { useState } from 'react';
import CloseRounded from '@mui/icons-material/CloseRounded';
import DeleteRounded from '@mui/icons-material/DeleteRounded';
import DoneRounded from '@mui/icons-material/DoneRounded';
import type { EditItemState } from './EditItemState';

export function EditItemComponent({ value, onDelete, onUpdate, onCancel }: EditItemState) {
  const [draft, setDraft] = useState(value);
  return (
    <span className="edititem">
      <div>{value}</div>
      <input
        className="edititem__input"
        id="edit-value-box"
        type="text"
        aria-label="Item name"
        value={draft}
        onChange={(e) => setDraft(e.currentTarget.value)}
      />
      <div className="edititem__buttons__row">
        <span className="edititem__button" aria-label="Save" onClick={() => onUpdate(draft)}>
          <DoneRounded />
        </span>
        <span className="edititem__button" aria-label="Delete" onClick={onDelete}>
          <DeleteRounded />
        </span>
        <span className="edititem__button" aria-label="Cancel" onClick={onCancel}>
          <CloseRounded />
        </span>
      </div>
    </span>
  );
}
