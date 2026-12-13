import AddCircleRounded from '@mui/icons-material/AddCircleRounded';
import CloudDownload from '@mui/icons-material/CloudDownload';
import DeleteRounded from '@mui/icons-material/DeleteRounded';
import SyncRounded from '@mui/icons-material/SyncRounded';
import './index.css';
import type { MainControlsState } from './MainControlsState';

function MainControls({ onAddExisting, onSync, onNew, onDelete }: MainControlsState) {
  return (
    <div className="main__buttons__row">
      <span className="main__button" aria-label="Open list" onClick={onAddExisting}>
        <CloudDownload />
      </span>
      <span className="main__button" aria-label="Sync" onClick={onSync}>
        <SyncRounded />
      </span>
      <span className="main__button" aria-label="New" onClick={onNew}>
        <AddCircleRounded />
      </span>
      <span className="main__button" aria-label="Delete list" onClick={onDelete}>
        <DeleteRounded />
      </span>
    </div>
  );
}

export default MainControls;
