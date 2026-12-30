/** Texts of the portal for businesses (src/business/), which has these, those of i18n/shared and, on the page “Team”, those of i18n/household. */
export const texts = {
  // The places, in the bar at the side or at the bottom: short words.
  'business.place.today': 'Today',
  'business.place.sell': 'Sell',
  'business.place.make': 'Make',
  'business.place.stock': 'Stock',
  'business.place.money': 'Money',
  'business.place.team': 'Team',

  'business.about': 'For small businesses such as a bakery, a café or a workshop: sell, make, and know what is left. Made for a tablet at the counter and a computer in the office.',
  'business.opening': 'Opening {name}',
  'business.signIn': 'Your account is the same one as in {family}.',
  'business.ended': 'You are no longer signed in. Sign in again to go on.',
  'business.noAccounts': 'Nobody can sign in on this server, so {name} cannot be used here.',
  'business.none': 'You are not in a business yet. Make one, or open an invitation from someone who has one.',
  'business.households': {
    one: 'Your household is in {family}: {names}.',
    other: 'Your households are in {family}: {names}.',
  },
  'business.toFamily': 'Open {family}',

  'business.new': 'New business',
  'business.new.create': 'Create',
  'business.choose': 'Which business?',
  'business.switch': 'Business: {name}',
  'business.gone': 'You are no longer in {name}.',
  // What the business does: it only changes the examples.
  'business.trade': 'What do you do?',
  'business.trade.hint': 'It only changes the examples you see here.',
  'business.trade.bakery': 'Bakery',
  'business.trade.cafe': 'Café',
  'business.trade.workshop': 'Workshop or 3D printing',
  'business.trade.other': 'Something else',

  // What each place is for.
  'business.today.text': 'What was sold and made today, what to make next, and what to buy.',
  'business.sell.text': 'Tap what someone buys, and it leaves the stock by itself.',
  'business.make.text': 'Say what you made and how many. The materials leave the stock by themselves.',
  'business.stock.text': 'Your products and materials, and how much is left of each.',
  'business.money.text': 'What came in, what it cost and what is left. Staff do not see this page.',
  'business.example': 'For example: {example}',
  'business.sell.bakery': '20 rolls and 3 loaves of bread.',
  'business.sell.cafe': '2 coffees and a slice of cake.',
  'business.sell.workshop': '2 phone stands and a lamp.',
  'business.sell.other': '3 pieces of one thing and 1 of another.',
  'business.make.bakery': '40 rolls from 3 kg of flour, 2 of them burnt.',
  'business.make.cafe': '12 slices of cake from 1 kg of apples.',
  'business.make.workshop': '6 phone stands from 300 g of filament, 1 failed print.',
  'business.make.other': '10 pieces from 2 kg of material, 1 that failed.',
  'business.stock.bakery': 'flour, butter, yeast, rolls, bread.',
  'business.stock.cafe': 'coffee beans, milk, cups, cake.',
  'business.stock.workshop': 'filament, screws, boxes, finished lamps.',
  'business.stock.other': 'materials, packaging, finished products.',

  // Until a place has its page.
  'business.soon': 'This page is not ready yet.',
  'business.soon.family': 'Until it is, {family} has this for you.',
  'business.soon.sales': 'See the last sales',
  'business.soon.stock': 'Open the stock',
  'business.soon.spending': 'Open the spending',

  'business.signOut.text': 'You are then signed out of {family} on this device too, and what both keep here of your account is removed. What was sent is still there when you sign in again.',
} as const;
