import { useSyncExternalStore } from 'react';
import { roleIn, type Party } from '../account/api';
import { JoinDialog } from '../account/JoinDialog';
import { householdHash } from '../account/route';
import { useAccount } from '../account/useAccount';
import { BrandTheme } from '../BrandTheme';
import { LanguagesOf } from '../i18n/LanguagesOf';
import type { AppUpdates } from '../pwa/appUpdates';
import { UpdatePrompt } from '../pwa/UpdatePrompt';
import type { BusinessSession } from './BusinessSession';
import { portalName } from './names';
import { isLastHash, moneyPart, placeFromHash, placeHash, stockDetail } from './places';
import { Portal } from './Portal';
import { StartPage } from './StartPage';
import { businessLanguages } from './texts';

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function Shell({ session }: { readonly session: BusinessSession }) {
  const { status, me, business } = useAccount(session);
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash);
  const { sales } = session;
  return status === 'signedIn' && me !== null && business !== null && sales !== null ? (
    // A key for each: nothing of one business stays on screen when it is another's turn.
    <Portal
      key={`${me.id} ${business.id}`}
      session={session}
      outbox={sales}
      me={me}
      business={business}
      place={placeFromHash(hash, business.role)}
      isLast={isLastHash(hash)}
      detail={stockDetail(hash)}
      part={moneyPart(hash)}
    />
  ) : (
    <StartPage session={session} />
  );
}

interface BusinessAppProps {
  readonly session: BusinessSession;
  /** The installed portal's own service worker (main.tsx). */
  readonly updates?: AppUpdates;
}

export function BusinessApp({ session, updates }: BusinessAppProps) {
  const joined = (party: Party): void => {
    if (party.kind !== 'business') {
      session.openFamily(householdHash);
      return;
    }
    const { me } = session.getState();
    // Staff begin with what they are here for; the others with who is here already.
    window.location.hash = placeHash(me !== null && roleIn(party, me.id) === 'staff' ? 'today' : 'team');
  };
  return (
    <LanguagesOf loader={businessLanguages}>
      <BrandTheme app="business">
        <Shell session={session} />
        <JoinDialog account={session} kind="business" onJoined={joined} />
        {updates !== undefined && <UpdatePrompt updates={updates} name={portalName} />}
      </BrandTheme>
    </LanguagesOf>
  );
}
