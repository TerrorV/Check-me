import { useTexts } from '../i18n/context';
import { useOpenList } from '../store/StoreContext';
import type { Item } from '../store/types';
import { reasonFor } from './reasonFor';
import { UnknownBarcodeDialog } from './UnknownBarcodeDialog';
import type { Ticking, Unresolved } from './useTicking';

/** The items to get, the candidates first. */
function choices({ candidates }: Unresolved, items: readonly Item[]): readonly Item[] {
  const outstanding = items.filter((item) => item.state === 'outstanding');
  const likely = (item: Item): boolean => candidates.some((candidate) => candidate.id === item.id);
  return [...outstanding.filter(likely), ...outstanding.filter((item) => !likely(item))];
}

/** The dialog that asks which item a barcode is, while there is such a question. */
export function BarcodeQuestion({ ticking: { question, pick, addBought, skip } }: { readonly ticking: Ticking }) {
  const texts = useTexts();
  const items = useOpenList()?.items ?? [];
  return (
    question !== null && (
      <UnknownBarcodeDialog
        barcode={question.barcode}
        reason={reasonFor(question, items, texts) ?? texts.t('scan.reason.new')}
        items={choices(question, items)}
        knownName={question.knownName}
        product={question.product}
        onPick={(item) => void pick(item)}
        onAddBought={(name, amount) => void addBought(name, amount)}
        onSkip={skip}
      />
    )
  );
}
