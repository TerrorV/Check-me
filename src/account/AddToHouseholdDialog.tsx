import { useState } from 'react';
import { useTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { AccessChoice } from './AccessChoice';
import type { AccountSession, LooseDocument } from './AccountSession';
import { maxDocumentNameLength, type Household, type HouseholdDocument } from './api';
import { describeAccountFailure } from './failures';

interface AddToHouseholdDialogProps {
  readonly account: AccountSession;
  readonly household: Household;
  readonly document: Pick<LooseDocument, 'id' | 'kind' | 'name' | 'onlyHere'>;
  readonly onAdded: () => void;
  readonly onClose: () => void;
}

/** Gives a list or a store this device has to the household. */
export function AddToHouseholdDialog({ account, household, document, onAdded, onClose }: AddToHouseholdDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  // Whoever has the link can open it now. That stays so unless the user says otherwise: others may be using it.
  const before: HouseholdDocument['access'] | null = document.onlyHere ? null : 'link';
  const [access, setAccess] = useState<HouseholdDocument['access']>(before ?? 'members');
  return (
    <NameDialog
      title={t('documents.add.title', { household: household.name })}
      submitLabel={t('documents.add')}
      initialName={document.name}
      maxLength={maxDocumentNameLength}
      onSubmit={async (name) => {
        const failure = await account.addToHousehold(household.id, { id: document.id, kind: document.kind, name, access });
        if (failure !== null) {
          return describeAccountFailure(failure, texts);
        }
        onAdded();
        return null;
      }}
      onClose={onClose}
    >
      <AccessChoice kind={document.kind} householdName={household.name} value={access} before={before} onChange={setAccess} />
    </NameDialog>
  );
}
