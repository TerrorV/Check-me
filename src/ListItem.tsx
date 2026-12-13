import './App.css';

interface ListItemProps {
  input: string;
  onClick?: (value: string) => void;
}

function ListItem({ input, onClick }: ListItemProps) {
  return (
    <div className="list-item" onClick={() => onClick?.(input)}>
      {input}
    </div>
  );
}

export default ListItem;
