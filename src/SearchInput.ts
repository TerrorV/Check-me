export interface SearchInput {
  listItems: string[];
  onSelect: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
}
