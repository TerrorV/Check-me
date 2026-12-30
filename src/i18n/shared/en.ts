/** Texts of what both apps have: this one and the portal for businesses (src/business/). English is the source of the other languages. */
export const texts = {
  'app.help': 'Help',
  'app.language': 'Language',
  'app.languageFailed': 'The language could not be loaded. Check the connection and try again.',

  'nav.label': 'Main places',

  'common.cancel': 'Cancel',
  'common.name': 'Name',
  'common.nameMissing': 'Enter a name.',
  'common.close': 'Close',
  'common.tryAgain': 'Try again',
  'common.copyLink': 'Copy link',
  'common.linkCopied': 'Link copied.',
  'common.sendLink': 'Send link',

  'account.open': 'Account',
  'account.signedInAs': 'Signed in as {name}',
  'account.signIn': 'Sign in',
  'account.signIn.cancelled': 'Signing in was cancelled.',
  'account.signIn.failed': 'Signing in did not work. Try again later.',
  'account.signOut': 'Sign out',
  'account.signOut.title': 'Sign out?',
  'account.unsent': {
    one: '{count} change has not been sent yet and will be lost.',
    other: '{count} changes have not been sent yet and will be lost.',
  },
  'account.problem.offline': 'The server cannot be reached. Check the connection and try again.',
  'account.problem.signedOut': 'You are no longer signed in. Sign in again first.',
  'account.problem.limited': 'Too many tries. Wait a minute and try again.',
  'account.problem.other': 'That did not work. Try again later.',

  'account.you': '{name} (you)',
  'account.problem.lastOwner': 'A household needs an owner. Make another member an owner first.',
  'account.problem.ownerOnly': 'Only an owner can do that.',
  'account.problem.notStaff': 'Staff cannot do that.',

  'join.title': 'Invitation to a household',
  'join.checking': 'Checking the invitation…',
  'join.signIn': 'Sign in to see which household it is and who invites you. You can still say no after that.',
  'join.text': '{invitedBy} invites you to the household {name}.',
  'join.effect': 'You will see and change its lists, stores and stock. Its members will see your name: {name}.',
  'join.title.business': 'Invitation to a business',
  'join.signIn.business': 'Sign in to see which business it is and who invites you. You can still say no after that.',
  'join.text.business': '{invitedBy} invites you to the business {name}.',
  'join.effect.staff': 'You will sell and make there. You see no prices. The others see your name: {name}.',
  'join.join': 'Join',
  'join.notNow': 'Not now',
  'join.invalid': 'This invitation is not valid. It may have expired, been withdrawn or been used up. Ask for a new one.',
  'join.notHere': 'There are no accounts here, so the invitation cannot be used.',

  'amount.quantity': 'Quantity',
  'amount.unit': 'Unit',
  'amount.decimals': 'Use a number with up to 3 decimals.',
  'amount.tooSmall': 'Use a number above 0.',

  // Only words on screen: what is stored and sent stays pcs, g, kg, ml or l.
  'unit.pcs': { one: 'pcs', other: 'pcs' },
  'unit.g': 'g',
  'unit.kg': 'kg',
  'unit.ml': 'ml',
  'unit.l': 'l',

  'edit.save': 'Save',
  'edit.unsaved': 'Save the changes?',
  'edit.unsaved.back': 'Keep editing',
  'edit.unsaved.discard': 'Do not save',

  'update.ready': 'A new version of {name} is ready.',
  'update.later': 'Later',
  'update.reload': 'Reload',
} as const;
