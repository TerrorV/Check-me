// What the parts that both apps show need of the session behind them: AccountSession here, BusinessSession in the portal.
import type { AccountFailure, AccountResult, ExportSize, Invitation, InvitationPreview, Me, NewInvitation, Party, PartyExport, Provider, Role } from './api';
import type { Watched } from './useAccount';

/** The ways to sign in; null until the server named them. */
export interface SignsIn extends Watched<{ readonly providers: readonly Provider[] | null }> {
  /** Leaves the page for the provider. */
  signIn(provider: string): void;
}

/** Changes of the account that would be lost with its data on this device. */
export interface CountsUnsent {
  unsent(): Promise<number>;
  sendUnsent(): Promise<void>;
}

/** The household or the business on screen, with its members. */
export interface PeopleSession extends CountsUnsent {
  loadHousehold(id: string): Promise<AccountResult<Party>>;
  setRole(id: string, accountId: string, role: Role): Promise<AccountResult<Party>>;
  removeMember(id: string, accountId: string): Promise<AccountResult<null>>;
  leaveHousehold(id: string): Promise<AccountFailure | null>;
  invite(id: string, role?: Role): Promise<AccountResult<NewInvitation>>;
  invitations(id: string): Promise<AccountResult<readonly Invitation[]>>;
  withdraw(id: string, invitationId: string): Promise<AccountResult<null>>;
  /** The file with everything it has, for owners: about how large it would be, begin it, and how far it is. */
  exportSize(id: string): Promise<AccountResult<ExportSize>>;
  startExport(id: string): Promise<AccountResult<PartyExport>>;
  findExport(id: string): Promise<AccountResult<PartyExport | null>>;
}

export interface JoinState {
  readonly status: 'unknown' | 'off' | 'signedOut' | 'signedIn' | 'ended';
  readonly providers: readonly Provider[] | null;
  readonly me: Me | null;
  readonly signInProblem: 'cancelled' | 'failed' | null;
  readonly invitation: string | null;
}

/** An invitation that was opened and waits for an answer. */
export interface JoinSession extends Watched<JoinState>, SignsIn {
  readonly getState: () => JoinState;
  check(): Promise<void>;
  lookAtInvitation(): Promise<AccountResult<InvitationPreview>>;
  acceptInvitation(): Promise<AccountResult<Party>>;
  dismissInvitation(): void;
}
