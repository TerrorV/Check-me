import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import ListItem from './ListItem';
import type { SearchInput } from './SearchInput';

export function SearchField({ listItems, onSelect, onOpen, onClose }: SearchInput) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showList, setShowList] = useState(false);

  const onChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const value = e.currentTarget.value;
    setSearchTerm(value);
    setShowList(value !== '');
    if (value !== '') {
      onOpen();
    } else {
      onClose();
    }
  };

  const onBlur = (): void => {
    setShowList(searchTerm !== '');
    if (searchTerm === '') {
      onClose();
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' && searchTerm.trim() !== '') {
      onSelect(searchTerm);
      onClose();
      setSearchTerm('');
      setShowList(false);
    }
  };

  const term = searchTerm.toLowerCase();
  return (
    <div>
      <div>
        <input
          className="main__search_input"
          id="search-box"
          type="text"
          aria-label="Add or search"
          value={searchTerm}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
        />
      </div>
      <span className="main__search">
        {showList &&
          listItems
            .filter((x) => x.toLowerCase().includes(term))
            .map((item) => (
              <ListItem
                key={item}
                input={item}
                onClick={() => {
                  onSelect(item);
                  setShowList(false);
                }}
              />
            ))}
      </span>
    </div>
  );
}
