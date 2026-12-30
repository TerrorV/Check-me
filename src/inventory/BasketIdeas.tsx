import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { documentsHash } from '../account/route';
import { useTexts } from '../i18n/context';
import { listHash } from '../routing/shareLink';
import { sameName } from '../store/applyOp';
import { useListStore, useOpenList } from '../store/StoreContext';
import { ideasFor, weeksForIdeas, type Idea, type IdeaId } from './basketIdeas';
import { readNotForUs, writeNotForUs } from './basketNotes';
import type { Basket } from './client';
import { addToShoppingList, shoppingListOf, type HouseholdList } from './shoppingList';

interface BasketIdeasProps {
  readonly basket: Basket;
  /** Null without accounts. */
  readonly householdId: string | null;
  /** The household's open lists, null while they are not known; undefined without accounts. */
  readonly lists: readonly HouseholdList[] | null | undefined;
}

/** What the last tap did. */
type Done = { readonly kind: 'added'; readonly item: string; readonly list: string | null } | { readonly kind: 'gone'; readonly id: IdeaId };

/** Up to three ideas for next time, each to be put on the list or never to be seen again. */
export function BasketIdeas({ basket, householdId, lists }: BasketIdeasProps) {
  const { t, formatNumber } = useTexts();
  const store = useListStore();
  const open = useOpenList();
  const [notForUs, setNotForUs] = useState(() => readNotForUs(householdId));
  const [done, setDone] = useState<Done | null>(null);
  const itemOf = (id: IdeaId): string => t(`inventory.basket.idea.${id}.item`);
  const ideas = ideasFor(basket, notForUs, itemOf);

  const list = lists == null ? null : shoppingListOf(lists, open?.id);
  /** Without accounts there is always one, or one is made. */
  const hasList = lists === undefined || list !== null;
  const isOnList = (item: string): boolean =>
    open !== null && (list === null || list.id === open.id) && open.items.some((x) => x.state === 'outstanding' && sameName(x.name, item));

  const add = async (id: IdeaId): Promise<void> => {
    const item = itemOf(id);
    await addToShoppingList(store, list?.id ?? null, item);
    setDone({ kind: 'added', item, list: list?.name ?? null });
  };
  const keep = (next: readonly string[]): void => {
    writeNotForUs(householdId, next);
    setNotForUs(next);
  };
  const drop = (id: IdeaId): void => {
    keep([...notForUs, id]);
    setDone({ kind: 'gone', id });
  };
  const undo = (id: IdeaId): void => {
    keep(notForUs.filter((x) => x !== id));
    setDone(null);
  };

  const why = ({ group, isUnseen }: Idea): string => {
    const name = t(`inventory.basket.group.${group}`);
    return isUnseen ? t('inventory.basket.notSeen', { groups: name }) : `${name}: ${t('inventory.basket.word.little')}`;
  };

  return (
    <Stack component="section" spacing={1.5} aria-labelledby="basket-ideas">
      <Typography id="basket-ideas" variant="subtitle1" component="h2">
        {t('inventory.basket.ideas')}
      </Typography>
      {ideas === 'few' ? (
        <Typography color="text.secondary">
          {t('inventory.basket.ideas.few', { needed: formatNumber(weeksForIdeas), count: basket.weeksWithPurchases })}
        </Typography>
      ) : ideas === 'unsorted' ? (
        <Typography color="text.secondary">{t('inventory.basket.ideas.unsorted')}</Typography>
      ) : ideas.length === 0 ? (
        <Typography color="text.secondary">{t('inventory.basket.ideas.none')}</Typography>
      ) : (
        <>
          {lists !== null && !hasList && (
            <Typography color="text.secondary">
              {t('inventory.basket.noList')} <Link href={documentsHash}>{t('account.documents')}</Link>
            </Typography>
          )}
          {ideas.map((idea) => {
            const item = itemOf(idea.id);
            const isThere = isOnList(item);
            return (
              <Card key={idea.id} variant="outlined" component="article" aria-label={item}>
                <CardContent sx={{ pb: 0 }}>
                  <Typography>{t(`inventory.basket.idea.${idea.id}`)}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {why(idea)}
                  </Typography>
                </CardContent>
                <CardActions sx={{ flexWrap: 'wrap' }} disableSpacing>
                  <Button disabled={isThere || !hasList} startIcon={isThere ? <CheckRounded /> : <AddRounded />} onClick={() => void add(idea.id)}>
                    {t(isThere ? 'inventory.basket.onList' : 'inventory.basket.add')}
                  </Button>
                  <Button color="inherit" onClick={() => drop(idea.id)}>
                    {t('inventory.basket.notForUs')}
                  </Button>
                </CardActions>
              </Card>
            );
          })}
        </>
      )}
      {typeof ideas !== 'string' && ideas.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('inventory.basket.general')}
        </Typography>
      )}
      <Box role="status">
        {done !== null && (
          <Alert
            severity="success"
            role="presentation"
            sx={{ flexWrap: 'wrap', overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 } }}
            action={
              done.kind === 'gone' ? (
                <Button color="inherit" size="small" onClick={() => undo(done.id)}>
                  {t('inventory.undo')}
                </Button>
              ) : (
                open !== null && (
                  <Button color="inherit" size="small" href={listHash(open.id)}>
                    {t('inventory.basket.openList')}
                  </Button>
                )
              )
            }
          >
            {done.kind === 'gone'
              ? t('inventory.basket.gone', { item: itemOf(done.id) })
              : done.list === null
                ? t('inventory.basket.added', { item: done.item })
                : t('inventory.basket.addedTo', { item: done.item, list: done.list })}
          </Alert>
        )}
      </Box>
    </Stack>
  );
}
