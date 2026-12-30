import { useId } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { wordFor, type Seen } from './basket';
import type { FoodGroup } from './client';

/** A product somebody tapped; its group is null while nobody has said it. */
export interface TappedProduct {
  readonly name: string;
  readonly group: FoodGroup | null;
}

interface GroupProps {
  readonly title: string;
  readonly word?: string;
  readonly group: FoodGroup | null;
  readonly products: readonly string[];
  readonly onProduct: (product: TappedProduct) => void;
}

function Group({ title, word, group, products, onProduct }: GroupProps) {
  const id = useId();
  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 1 }}>
        <Typography id={id} component="h4" sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        {word !== undefined && (
          <Typography variant="body2" color="text.secondary">
            {word}
          </Typography>
        )}
      </Box>
      <Box component="ul" aria-labelledby={id} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, listStyle: 'none', p: 0, m: 0, mt: 0.5 }}>
        {products.map((name) => (
          <Box key={name} component="li" sx={{ maxWidth: '100%' }}>
            <Chip
              label={name}
              variant="outlined"
              aria-haspopup="dialog"
              onClick={() => onProduct({ name, group })}
              // A long name takes several lines.
              sx={{ height: 'auto', minHeight: 36, maxWidth: '100%', borderRadius: 4.5, '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: 0.5 } }}
            />
          </Box>
        ))}
      </Box>
    </Box>
  );
}

interface SeenGroupsProps {
  readonly seen: Seen;
  readonly span: 'week' | 'all';
  readonly onProduct: (product: TappedProduct) => void;
}

/** The food groups with their products and a word each, what was not seen, and what is not sorted. */
export function SeenGroups({ seen: { groups, unsorted, notSeen }, span, onProduct }: SeenGroupsProps) {
  const { t, formatList } = useTexts();
  return (
    <Stack spacing={2}>
      {groups.map(({ group, products }) => {
        const word = wordFor(group, products.length, span);
        return (
          <Group
            key={group}
            title={t(`inventory.basket.group.${group}`)}
            word={word === null ? undefined : t(`inventory.basket.word.${word}`)}
            group={group}
            products={products}
            onProduct={onProduct}
          />
        );
      })}
      {notSeen !== null && notSeen.length > 0 && (
        <Typography>{t('inventory.basket.notSeen', { groups: formatList(notSeen.map((group) => t(`inventory.basket.group.${group}`))) })}</Typography>
      )}
      {unsorted.length > 0 && <Group title={t('inventory.basket.unsorted')} group={null} products={unsorted} onProduct={onProduct} />}
    </Stack>
  );
}
