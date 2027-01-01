import { useState } from 'react';
import { useTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { newId } from '../store/newId';
import type { AccountSession } from './AccountSession';
import { maxDocumentNameLength, type Household } from './api';
import { describeAccountFailure } from './failures';

interface NewDocumentDialogProps {
  readonly account: AccountSession;
  readonly household: Household;
  /** `event`: a list that anyone with its link can open. The other two are for members only. */
  readonly kind: 'list' | 'store' | 'event';
  readonly onCreated: (id: string, name: string) => void;
  readonly onClose: () => void;
}

/** Makes a list or a store of the household. It needs a connection, because the household must know it first. */
export function NewDocumentDialog({ account, household, kind, onCreated, onClose }: NewDocumentDialogProps) {
  const texts = useTexts();
  const { t, formatDate } = texts;
  // The same for every try of one dialog, so that no try makes a second one.
  const [id] = useState(newId);
  const isEvent = kind === 'event';
  // Unless somebody switches it off, in the options of the list (PLAN.md D38).
  const feedsInventory = __FEATURE_INVENTORY__ && kind !== 'store';
  return (
    <NameDialog
      title={t(isEvent ? 'documents.event' : kind === 'list' ? 'app.newList' : 'documents.newStore')}
      text={isEvent ? [t('documents.event.text'), ...(feedsInventory ? [t('inventory.feeds.event')] : [])].join(' ') : undefined}
      submitLabel={t(isEvent ? 'documents.event.create' : 'account.newHousehold.create')}
      initialName={isEvent ? t('documents.event.name', { date: formatDate(new Date()) }) : ''}
      maxLength={maxDocumentNameLength}
      onSubmit={async (name) => {
        const failure = await account.createDocument(household.id, {
          id,
          kind: kind === 'store' ? 'store' : 'list',
          name,
          access: isEvent ? 'link' : 'members',
          feedsInventory,
        });
        if (failure !== null) {
          return describeAccountFailure(failure, texts);
        }
        onCreated(id, name);
        return null;
      }}
      onClose={onClose}
    />
  );
}
