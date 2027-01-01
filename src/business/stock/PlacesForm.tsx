import { useState, type FormEvent } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { InventoryApi, StockItem } from '../../inventory/client';
import { describeFailure, isGone, type Problem } from '../../inventory/failures';
import { findOrMakePlaces, maxPlaceName, placeNames } from '../../inventory/itemPlaces';
import { createPlacesApi } from '../../inventory/placesClient';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { useTexts } from '../../i18n/context';
import { useStockTexts } from './stockTexts';

interface PlacesFormProps {
  readonly api: InventoryApi;
  readonly item: StockItem;
  /** The names of the places there are. */
  readonly places: readonly string[];
  readonly onSaved: (item: StockItem) => void;
  readonly onGone: () => void;
}

/** Where an item is kept: any of the places there are, and new ones by typing their names. */
export function PlacesForm({ api, item, places, onSaved, onGone }: PlacesFormProps) {
  const texts = useTexts();
  const t = useStockTexts();
  /** Null until something is changed here: then those of the item show, also when it is read again. */
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = `places-${item.id}-title`;
  const names = chosen ?? item.locations.map(({ name }) => name);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setFailure(null);
    setBusy(true);
    // A name that is typed and not yet one of the places counts too.
    const found = await findOrMakePlaces(api, placeNames([...names, typed]));
    const result = found.ok ? await api.insights(createPlacesApi).setPlaces(item.id, found.value.map(({ id }) => id)) : found;
    setBusy(false);
    if (result.ok) {
      setChosen(null);
      setTyped('');
      onSaved(result.value);
    } else if (found.ok && isGone(result)) {
      onGone();
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  return (
    <Stack component="form" noValidate spacing={2} aria-labelledby={titleId} onSubmit={(event) => void save(event)}>
      <Typography id={titleId} variant="subtitle1" component="h3">
        {t('stock.places')}
      </Typography>
      <Autocomplete
        multiple
        freeSolo
        options={places}
        value={[...names]}
        inputValue={typed}
        onChange={(_, value) => setChosen(placeNames(value))}
        onInputChange={(_, value) => setTyped(value)}
        renderInput={(params) => (
          <TextField
            {...params}
            label={t('stock.places.field')}
            helperText={t('stock.places.help')}
            slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, maxLength: maxPlaceName } }}
          />
        )}
      />
      {failure !== null && <ProblemAlert problem={failure} />}
      <div>
        <Button type="submit" variant="outlined" disabled={busy}>
          {t('stock.places.save')}
        </Button>
      </div>
    </Stack>
  );
}
