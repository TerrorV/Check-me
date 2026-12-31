import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import DeleteRounded from '@mui/icons-material/DeleteRounded';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTexts } from '../i18n/context';
import { useBackCloses } from '../navigation/useBackCloses';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { UnsavedDialog } from '../screens/UnsavedDialog';
import { normalizeName, sameName } from '../store/applyOp';
import { maxNameLength } from '../store/types';
import type { InventoryApi, InventoryFailure, ProductionMode, Recipe, RecipeRequest, StockItem } from './client';
import { describeFailure, general, isGone, type Problem } from './failures';
import { ItemAmountFields } from './ItemAmountFields';
import { ProblemAlert } from './ProblemAlert';
import {
  baseUnitOf,
  contentOf,
  draftOf,
  emptyLine,
  lineOf,
  newItemsOf,
  pickedName,
  problemsOf,
  settled,
  usedLines,
  usualUnitOf,
  withItems,
  type AmountDraft,
  type RecipeDraft,
  type RecipeProblems,
} from './recipeDraft';

const modes: readonly ProductionMode[] = ['toOrder', 'forStock'];
const nothingWrong: RecipeProblems = { lines: new Map() };

interface RecipeDialogProps {
  readonly api: InventoryApi;
  /** Null for a new one. */
  readonly recipe: Recipe | null;
  /** What a new one makes, where that is known. */
  readonly product?: StockItem;
  readonly items: readonly StockItem[];
  /** The items as InventoryService has them now; some may have been added here. */
  readonly onItems: (items: readonly StockItem[]) => void;
  readonly onSaved: (recipe: Recipe) => void;
  readonly onDeleted: (recipe: Recipe) => void;
  /** Without saving. */
  readonly onClose: () => void;
}

/** What something is made of, and what comes out of it (InventoryService PLAN D20): to enter, change or delete. */
export function RecipeDialog({ api, recipe, product, items, onItems, onSaved, onDeleted, onClose }: RecipeDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [initial] = useState(() => draftOf(recipe, product ?? null, texts));
  const [draft, setDraft] = useState(initial);
  /** The recipe that is replaced; none any more when it was deleted meanwhile. */
  const [replaces, setReplaces] = useState(recipe?.id ?? null);
  const [problems, setProblems] = useState(nothingWrong);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** It was to close with something typed that is not saved. */
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(initial.lines.length);
  const form = useRef<HTMLFormElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [refusals, setRefusals] = useState(0);

  // To the first field that is wrong: it may be scrolled out of sight.
  useEffect(() => {
    if (refusals > 0) {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wrong] button, [data-wrong] input')?.focus();
    }
  }, [refusals]);

  const makes = draft.product.item;
  // Servings are for a meal. Of a product it is said how many there are; an earlier recipe may have both.
  const asksServings = ({ product: { item } }: RecipeDraft): boolean => item === null || initial.servings !== '1';

  const mayClose = (): boolean => {
    if (busy || deleting) {
      return false;
    }
    if (asking || contentOf(settled(draft, items)) !== contentOf(initial)) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const close = useBackCloses(mayClose, onClose);

  const edit = (change: Partial<RecipeDraft>, settled: Partial<RecipeProblems>): void => {
    setDraft((current) => ({ ...current, ...change }));
    setProblems((current) => ({ ...current, ...settled }));
  };
  const editLine = (key: number, value: AmountDraft): void => {
    setDraft((current) => ({ ...current, lines: current.lines.map((line) => (line.key === key ? { ...value, key } : line)) }));
    setProblems((current) => ({ ...current, lines: new Map([...current.lines].filter(([other]) => other !== key)) }));
  };
  const editProduct = (value: AmountDraft): void =>
    // A line may have been wrong only because it was the product.
    edit({ product: value }, { product: undefined, ...((value.item !== makes || value.typed !== '') && { lines: nothingWrong.lines, mode: undefined }) });
  const addLine = (): void => {
    setDraft((current) => ({ ...current, lines: [...current.lines, emptyLine(nextKey)] }));
    setNextKey(nextKey + 1);
  };
  const removeLine = (key: number): void => {
    setDraft((current) => {
      const left = current.lines.filter((line) => line.key !== key);
      return { ...current, lines: left.length > 0 ? left : [emptyLine(nextKey)] };
    });
    setNextKey(nextKey + 1);
    addButton.current?.focus();
  };

  const settle = (): void => setDraft((current) => settled(current, items));

  const refuse = (wrong: RecipeProblems): void => {
    setProblems(wrong);
    setRefusals((n) => n + 1);
  };

  /** Adds the items that are new; the draft with them, or null after showing why not. */
  const addItems = async (ready: RecipeDraft): Promise<RecipeDraft | null> => {
    const wanted = newItemsOf(ready);
    if (wanted.length === 0) {
      return ready;
    }
    // One may be there by now: from somebody else, or from an earlier try that got no answer.
    const fresh = await api.getItems();
    if (!fresh.ok) {
      setFailure(describeFailure(fresh, texts));
      return null;
    }
    let known: readonly StockItem[] = fresh.value;
    let refused: Problem | null = null;
    for (const { name, unit } of wanted.filter((item) => !known.some((x) => sameName(x.name, item.name)))) {
      const added = await api.createItem(name, unit);
      if (!added.ok) {
        refused = added.status === 400 ? general(t('inventory.recipes.itemNotAdded', { name }), added) : describeFailure(added, texts);
        break;
      }
      known = [...known, added.value];
    }
    onItems(known);
    setDraft((current) => withItems(current, known));
    if (refused !== null) {
      setFailure(refused);
      return null;
    }
    const complete = withItems(ready, known);
    const wrong = problemsOf(complete, known, texts);
    if (wrong !== null) {
      refuse(wrong);
      return null;
    }
    return complete;
  };

  /** Shows why InventoryService did not take it, at the field it is about where that is known. */
  const explain = async (result: InventoryFailure, sent: RecipeDraft, makesName: string): Promise<void> => {
    if (replaces !== null && isGone(result)) {
      setReplaces(null);
      setFailure({ text: t('inventory.recipes.wasDeleted', { save: t('edit.save') }) });
      return;
    }
    if (result.code === 'recipe-name-taken') {
      refuse({ ...nothingWrong, name: t('inventory.recipes.nameTaken', { name: normalizeName(sent.name) }) });
      return;
    }
    if (result.code === 'recipe-product-taken' && result.recipeName !== undefined) {
      refuse({ ...nothingWrong, product: { item: t('inventory.recipes.productTaken', { name: makesName, recipe: result.recipeName }) } });
      return;
    }
    if (result.status === 400 || result.status === 422) {
      // An item was deleted or takes other units now; the answer does not say which line it is about.
      const fresh = await api.getItems();
      if (fresh.ok) {
        onItems(fresh.value);
        const wrong = problemsOf(sent, fresh.value, texts);
        if (wrong !== null) {
          refuse(wrong);
          return;
        }
      }
    }
    setFailure(describeFailure(result, texts));
  };

  const send = async (checked: RecipeDraft): Promise<Recipe | null> => {
    const ready = await addItems(checked);
    if (ready === null) {
      return null;
    }
    const request: RecipeRequest = {
      name: normalizeName(ready.name),
      servings: Number(ready.servings),
      lines: usedLines(ready).map(lineOf),
      product: ready.product.item === null || ready.mode === null ? null : { ...lineOf(ready.product), mode: ready.mode },
      // Entered where the costs are; without it here the recipe would lose it.
      ...(recipe?.otherCost !== undefined && { otherCost: recipe.otherCost }),
    };
    const result = await (replaces === null ? api.createRecipe(request) : api.replaceRecipe(replaces, request));
    if (result.ok) {
      return result.value;
    }
    // By its name before the new items were added: `items` does not have those yet.
    await explain(result, ready, pickedName(checked.product.item, items) ?? '');
    return null;
  };

  const save = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setFailure(null);
    const complete = settled(draft, items);
    setDraft(complete);
    // Servings are not asked for when it makes something, and that may have been typed just now.
    const entered = asksServings(complete) ? complete : { ...complete, servings: '1' };
    const wrong = problemsOf(entered, items, texts);
    if (wrong !== null) {
      refuse(wrong);
      return;
    }
    setProblems(nothingWrong);
    setBusy(true);
    const saved = await send(entered);
    setBusy(false);
    if (saved !== null) {
      close(() => onSaved(saved));
    }
  };

  const remove = async (gone: Recipe): Promise<void> => {
    setDeleteProblem(null);
    setBusy(true);
    const result = await api.deleteRecipe(gone.id);
    setBusy(false);
    if (result.ok || isGone(result)) {
      close(() => onDeleted(gone));
      return;
    }
    setDeleteProblem(describeFailure(result, texts).text);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void save();
  };

  return (
    <>
      <Dialog open fullWidth fullScreen={isPhone} onClose={() => mayClose() && close(onClose)} aria-labelledby={`${id}-title`}>
        <Box
          component="form"
          ref={form}
          noValidate
          onSubmit={submit}
          sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}
        >
          <DialogTitle id={`${id}-title`}>{t(replaces === null ? 'inventory.recipes.add' : 'inventory.recipes.change')}</DialogTitle>
          <DialogContent>
            <Stack spacing={3} sx={{ pt: 1 }}>
              <TextField
                autoFocus={initial.name === ''}
                label={t('common.name')}
                autoComplete="off"
                value={draft.name}
                onChange={(e) => edit({ name: e.target.value }, { name: undefined })}
                error={problems.name !== undefined}
                helperText={problems.name}
                slotProps={{ htmlInput: { maxLength: maxNameLength } }}
              />
              <Stack spacing={3} component="section" aria-labelledby={`${id}-lines`}>
                <Typography id={`${id}-lines`} variant="subtitle1" component="h3">
                  {t('inventory.recipes.madeOf')}
                </Typography>
                {draft.lines.map((line, index) => {
                  const name = pickedName(line.item, items) ?? t('inventory.recipes.line', { number: index + 1 });
                  return (
                    <div key={line.key} role="group" aria-label={name}>
                      <ItemAmountFields
                        value={line}
                        items={items}
                        problems={problems.lines.get(line.key)}
                        itemLabel={t('inventory.item')}
                        quantityLabel={t('amount.quantity')}
                        firstUnit={(item) => usualUnitOf(item, items)}
                        autoFocus={line.key >= initial.lines.length || (index === 0 && line.item === null && initial.name !== '')}
                        onChange={(value) => editLine(line.key, value)}
                        onLeave={settle}
                        action={
                          draft.lines.length > 1 && (
                            <IconButton aria-label={t('inventory.recipes.removeLine', { name })} onClick={() => removeLine(line.key)}>
                              <DeleteRounded />
                            </IconButton>
                          )
                        }
                      />
                    </div>
                  );
                })}
                <Box>
                  <Button ref={addButton} startIcon={<AddRounded />} onClick={addLine}>
                    {t('inventory.recipes.addLine')}
                  </Button>
                </Box>
              </Stack>
              {asksServings(draft) && (
                <TextField
                  size="small"
                  label={t('inventory.recipe.servings')}
                  autoComplete="off"
                  value={draft.servings}
                  onChange={(e) => edit({ servings: e.target.value }, { servings: undefined })}
                  error={problems.servings !== undefined}
                  helperText={problems.servings ?? t('inventory.recipes.servingsHelp')}
                  slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }}
                />
              )}
              <Stack spacing={2} component="section" aria-labelledby={`${id}-product`}>
                <Typography id={`${id}-product`} variant="subtitle1" component="h3">
                  {t('inventory.recipes.product')}
                </Typography>
                <ItemAmountFields
                  value={draft.product}
                  items={items}
                  problems={problems.product}
                  itemLabel={t('inventory.item')}
                  itemHelp={t('inventory.recipes.productHelp')}
                  quantityLabel={t('inventory.recipes.howMany')}
                  suggestedName={draft.name}
                  // What is made is mostly counted; anything else is one tap away.
                  firstUnit={(item) => baseUnitOf(item, items) ?? 'pcs'}
                  onChange={editProduct}
                  onLeave={settle}
                />
                {makes !== null && (
                  <FormControl error={problems.mode !== undefined} data-wrong={problems.mode !== undefined || undefined}>
                    <FormLabel id={`${id}-mode`}>{t('inventory.recipes.mode')}</FormLabel>
                    <RadioGroup
                      aria-labelledby={`${id}-mode`}
                      aria-describedby={problems.mode === undefined ? undefined : `${id}-mode-problem`}
                      value={draft.mode}
                      onChange={(_, value) => edit({ mode: value as ProductionMode }, { mode: undefined })}
                    >
                      {modes.map((mode) => (
                        <div key={mode}>
                          <FormControlLabel
                            value={mode}
                            control={<Radio slotProps={{ input: { 'aria-describedby': `${id}-${mode}` } }} />}
                            label={t(`inventory.recipes.mode.${mode}`)}
                          />
                          <Typography id={`${id}-${mode}`} variant="body2" color="text.secondary" sx={{ ml: 4, mb: 1 }}>
                            {t(`inventory.recipes.mode.${mode}.help`)}
                          </Typography>
                        </div>
                      ))}
                    </RadioGroup>
                    {problems.mode !== undefined && (
                      <FormHelperText id={`${id}-mode-problem`} role="alert">
                        {problems.mode}
                      </FormHelperText>
                    )}
                  </FormControl>
                )}
              </Stack>
            </Stack>
          </DialogContent>
          {/* Above the buttons and not among the fields, where it could be scrolled out of sight. */}
          {failure !== null && <ProblemAlert problem={failure} sx={{ mx: 2, flexShrink: 0 }} />}
          <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            {recipe !== null && replaces !== null && (
              <Button color="error" startIcon={<DeleteOutlineRounded />} disabled={busy} onClick={() => setDeleting(true)} sx={{ mr: 'auto' }}>
                {t('inventory.recipes.delete')}
              </Button>
            )}
            <Button disabled={busy} onClick={() => mayClose() && close(onClose)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              {t('edit.save')}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      {asking && (
        <UnsavedDialog
          text={t('inventory.recipes.unsaved')}
          onBack={() => setAsking(false)}
          onDiscard={() => close(onClose)}
          onSave={() => {
            setAsking(false);
            void save();
          }}
        />
      )}
      {deleting && recipe !== null && (
        <ConfirmDialog
          title={t('inventory.recipes.delete.title', { name: recipe.name })}
          lines={[t('inventory.recipes.delete.text')]}
          confirmLabel={t('inventory.recipes.delete')}
          problem={deleteProblem}
          disabled={busy}
          onConfirm={() => void remove(recipe)}
          onClose={() => {
            if (!busy) {
              setDeleting(false);
              setDeleteProblem(null);
            }
          }}
        />
      )}
    </>
  );
}
