// What signing in and invitations put into the address, taken out before anything else sees it. For both apps.
import { writeInvitation } from './accountStorage';
import { invitationFromHash } from './route';

export function setHash(hash: string): void {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
}

/** Takes `signin=cancelled` or `signin=failed` out of the address (accounts-v1.md). */
export function takeSignInProblem(): 'cancelled' | 'failed' | null {
  const url = new URL(window.location.href);
  const outcome = url.searchParams.get('signin');
  if (outcome === null) {
    return null;
  }
  url.searchParams.delete('signin');
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  return outcome === 'cancelled' ? 'cancelled' : 'failed';
}

/** Takes the token of an invitation out of the address, and puts `hash` there instead. It waits in this tab for an answer. */
export function takeInvitation(hash = ''): string | null {
  const token = invitationFromHash(window.location.hash);
  if (token !== null) {
    setHash(hash);
    writeInvitation(token);
  }
  return token;
}
