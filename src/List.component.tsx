import EditRounded from '@mui/icons-material/EditRounded';
import ListItem from './ListItem';
import type { ListInput } from './ListInput';

export function ListComponent({ listItems, onSelect, onEdit, reverse }: ListInput) {
  const items = reverse ? [...listItems].reverse() : listItems;
  return (
    <>
      {items.map((item) => (
        <span className="list_component__item" key={item}>
          <ListItem input={item} onClick={onSelect} />
          <div onClick={() => onEdit(item)} className="list_component__button" aria-label={`Edit ${item}`}>
            <EditRounded />
          </div>
        </span>
      ))}
    </>
  );
}
