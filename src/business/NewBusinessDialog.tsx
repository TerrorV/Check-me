import { useState } from 'react';
import { maxAccountNameLength } from '../account/api';
import { describePartyFailure } from '../account/partyFailures';
import { useSharedTexts } from '../i18n/context';
import { NameDialog } from '../screens/NameDialog';
import { newId } from '../store/newId';
import type { BusinessSession } from './BusinessSession';
import { placeHash } from './places';
import { useBusinessTexts } from './texts';
import { TradeChoice } from './TradeChoice';
import type { Trade } from './trades';

/** Asks for the name and for what the business does, and makes it. */
export function NewBusinessDialog({ session, onClose }: { readonly session: BusinessSession; readonly onClose: () => void }) {
  const { t } = useBusinessTexts();
  const shared = useSharedTexts();
  /** The same for every try of one dialog. */
  const [id] = useState(newId);
  const [trade, setTrade] = useState<Trade>('bakery');
  return (
    <NameDialog
      title={t('business.new')}
      submitLabel={t('business.new.create')}
      maxLength={maxAccountNameLength}
      onSubmit={async (name) => {
        const failure = await session.createBusiness(id, name, trade);
        if (failure !== null) {
          return describePartyFailure(failure, shared);
        }
        window.location.hash = placeHash('today');
        return null;
      }}
      onClose={onClose}
    >
      <TradeChoice trade={trade} onChange={setTrade} />
    </NameDialog>
  );
}
