import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  // The places, in the bar at the side or at the bottom: short words.
  'business.place.today': 'Днес',
  'business.place.sell': 'Продай',
  'business.place.make': 'Направи',
  'business.place.stock': 'Склад',
  'business.place.money': 'Пари',
  'business.place.team': 'Екип',

  'business.about': 'За малки фирми, например пекарна, кафене или работилница: продаваш, произвеждаш и знаеш какво е останало. Направено е за таблет на щанда и компютър в офиса.',
  'business.opening': 'Отваря се {name}',
  'business.signIn': 'Профилът ти е същият като в {family}.',
  'business.ended': 'Вече не си в профила си. Влез отново, за да продължиш.',
  'business.noAccounts': 'На този сървър няма как да се влезе в профил, затова {name} не може да се използва тук.',
  'business.none': 'Още не си във фирма. Създай своя или отвори покана от някого, който има.',
  'business.households': {
    one: 'Домакинството ти е в {family}: {names}.',
    other: 'Домакинствата ти са в {family}: {names}.',
  },
  'business.toFamily': 'Отвори {family}',

  'business.new': 'Нова фирма',
  'business.new.create': 'Създай',
  'business.choose': 'Коя фирма?',
  'business.switch': 'Фирма: {name}',
  'business.gone': 'Вече не си в „{name}“.',
  // What the business does: it only changes the examples.
  'business.trade': 'С какво се занимаваш?',
  'business.trade.hint': 'Променя само примерите, които виждаш тук.',
  'business.trade.bakery': 'Пекарна',
  'business.trade.cafe': 'Кафене',
  'business.trade.workshop': 'Работилница или 3D печат',
  'business.trade.other': 'Друго',

  // What each place is for.
  'business.today.text': 'Какво е продадено и произведено днес, какво да се направи след това и какво да се купи.',
  'business.sell.text': 'Докосни това, което някой купува, и то само излиза от склада.',
  'business.make.text': 'Кажи какво си направил и колко. Материалите сами излизат от склада.',
  'business.stock.text': 'Продуктите и материалите ти и колко е останало от всяко.',
  'business.money.text': 'Какво е влязло, колко е струвало и какво остава. Персоналът не вижда тази страница.',
  'business.example': 'Например: {example}',
  'business.sell.bakery': '20 питки и 3 хляба.',
  'business.sell.cafe': '2 кафета и парче торта.',
  'business.sell.workshop': '2 поставки за телефон и лампа.',
  'business.sell.other': '3 броя от едно и 1 от друго.',
  'business.make.bakery': '40 питки от 3 кг брашно, 2 от тях са изгорели.',
  'business.make.cafe': '12 парчета торта от 1 кг ябълки.',
  'business.make.workshop': '6 поставки за телефон от 300 г филамент и 1 неуспешен печат.',
  'business.make.other': '10 броя от 2 кг материал, 1 е неуспешен.',
  'business.stock.bakery': 'брашно, масло, мая, питки, хляб.',
  'business.stock.cafe': 'кафе на зърна, мляко, чаши, торта.',
  'business.stock.workshop': 'филамент, винтове, кутии, готови лампи.',
  'business.stock.other': 'материали, опаковки, готови продукти.',

  // Until a place has its page.
  'business.soon': 'Тази страница още не е готова.',
  'business.soon.family': 'Дотогава го има в {family}.',
  'business.soon.sales': 'Виж последните продажби',
  'business.soon.stock': 'Отвори склада',
  'business.soon.spending': 'Отвори разходите',

  'business.signOut.text': 'Така излизаш и от {family} на това устройство, а каквото двете приложения пазят тук за профила ти, се премахва. Изпратеното ще е там, когато влезеш отново.',
} as const satisfies Translation<typeof english>;
