import { useState } from 'react';
import { useTexts } from '../i18n/context';
import type { StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { FormDialog } from './FormDialog';
import type { InsightsApi } from './insightsClient';
import { PackFields } from './PackFields';
import { emptyPack, readPack, type PackProblems, type PackUnit } from './packSize';

interface PackDialogProps {
  readonly api: InsightsApi;
  readonly item: StockItem;
  readonly asked: PackUnit;
  /** The item takes the unit now. */
  readonly onSaved: (item: StockItem) => void;
  readonly onClose: () => void;
}

/** Asks for the size of a pack, and keeps it for the item. */
export function PackDialog({ api, item, asked, onSaved, onClose }: PackDialogProps) {
  const texts = useTexts();
  const [draft, setDraft] = useState(() => emptyPack(item));
  const [problems, setProblems] = useState<PackProblems>({});
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    setFailure(null);
    const answer = readPack(asked, draft, item, texts);
    if ('problems' in answer) {
      setProblems(answer.problems);
      setRefusals((n) => n + 1);
      return;
    }
    setBusy(true);
    const result = await api.setPackSize(item.id, answer.size);
    setBusy(false);
    if (result.ok) {
      close(() => onSaved(result.value));
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  return (
    <FormDialog
      {...{ busy, failure, refusals, onClose }}
      title={item.name}
      unsaved={null}
      onSave={(close) => void save(close)}
    >
      <PackFields
        {...{ asked, item, problems }}
        autoFocus
        value={draft}
        onChange={(value) => {
          setDraft(value);
          setProblems({});
        }}
      />
    </FormDialog>
  );
}
