import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'day.loading': 'Преглеждане на днешния ден',
  'day.unread': 'Продаденото и направеното днес не можа да се прочете.',
  'day.old': 'Няма връзка със сървъра. Това е към {when}.',

  'day.sold': 'Продадено днес',
  'day.sold.none': 'Днес още нищо не е продадено.',
  'day.sold.for': 'Постъпили са {amount}.',
  'day.sold.atLeast': 'Постъпили са поне {amount}. Част от продаденото е без продажна цена.',
  'day.sold.unpriced': 'Без продажна цена: {amount}',
  'day.sold.waiting': 'Продажбите, които чакат на това устройство, още не са включени тук.',
  'day.sell': 'Продай',

  'day.made': 'Направено днес',
  'day.made.none': 'Днес още нищо не е направено.',
  'day.made.failed': 'брак: {amount}',

  'day.next': 'Какво да се направи сега',
  'day.next.none': 'Има достатъчно от всичко, което правиш.',
  'day.next.nothing': 'Още нищо не се прави за склад.',
  'day.next.lasts': 'При обичайните продажби стига до {date}',
  'day.next.keep': 'Искаш да има поне {amount}',
  'day.make': 'Направи',

  'day.buy': 'Какво да се купи',
  'day.buy.none': 'Нищо не е на свършване.',
  'day.buy.lasts': 'Свършва около {date}',
  'day.buy.lowAt': 'Малко е при {amount}',
  'day.buy.put': 'Добави в списъка',
  'day.buy.putThis': 'Добави в списъка: {name}',
  'day.buy.putAll': { one: 'Добави {count} артикул в списъка', other: 'Добави всичките {count} артикула в списъка' },
  'day.buy.on': 'В списъка е',
  'day.buy.allOn': 'Всичко е в списъка „{list}“.',
  'day.buy.done': 'В списъка „{list}“: {names}.',
  'day.buy.which': 'Списък',
  'day.buy.newList': 'Фирмата още няма списък. Първият се прави вместо теб, с името „{list}“.',
  'day.buy.listName': 'Списък за пазаруване',
  'day.buy.open': 'Отвори списъка',
  'day.buy.unread': 'Списъците на фирмата не можаха да се прочетат.',
  'day.buy.full': 'Списъкът е пълен. Първо махни нещо от него.',

  'day.soon': 'Какво да се използва скоро',
  'day.soon.none': 'Нищо не трябва да се използва до една седмица.',

  'day.who': 'Кой какво направи напоследък',
  'day.who.span': 'През последните 7 дни.',
  'day.who.none': 'През последните 7 дни нищо не е продадено или направено.',
  'day.who.unread': 'Не можа да се прочете кой какво е направил.',
  'day.who.sales': { one: '{count} продажба', other: '{count} продажби' },
  'day.who.batches': { one: '{count} партида', other: '{count} партиди' },
  'day.who.former': 'Бивш член',
  'day.who.unknown': 'Не се знае кой',
  'day.who.undone': 'Отменено',
  'day.who.all': 'Всички продажби и партиди',
} as const satisfies Translation<typeof english>;
