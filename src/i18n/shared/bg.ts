import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'app.help': 'Помощ',
  'app.language': 'Език',
  'app.languageFailed': 'Езикът не се зареди. Провери връзката и опитай пак.',

  'nav.label': 'Основни места',

  'common.cancel': 'Отказ',
  'common.name': 'Име',
  'common.nameMissing': 'Въведи име.',
  'common.close': 'Затвори',
  'common.tryAgain': 'Опитай пак',
  'common.copyLink': 'Копирай връзката',
  'common.linkCopied': 'Връзката е копирана.',
  'common.sendLink': 'Изпрати връзката',

  'account.open': 'Профил',
  'account.signedInAs': 'Влязъл профил: {name}',
  'account.signIn': 'Вход',
  'account.signIn.cancelled': 'Входът беше отказан.',
  'account.signIn.failed': 'Входът не се получи. Опитай пак по-късно.',
  'account.signOut': 'Изход',
  'account.signOut.title': 'Излизаш ли от профила?',
  'account.unsent': {
    one: '{count} промяна още не е изпратена и ще се загуби.',
    other: '{count} промени още не са изпратени и ще се загубят.',
  },
  'account.problem.offline': 'Няма връзка със сървъра. Провери интернета и опитай пак.',
  'account.problem.signedOut': 'Вече не си в профила си. Първо влез отново.',
  'account.problem.limited': 'Твърде много опити. Изчакай минута и опитай пак.',
  'account.problem.other': 'Не се получи. Опитай пак по-късно.',

  'account.you': '{name} (ти)',
  'account.problem.lastOwner': 'Домакинството трябва да има собственик. Първо направи друг член собственик.',
  'account.problem.ownerOnly': 'Само собственик може да направи това.',
  'account.problem.notStaff': 'Служителите не могат да правят това.',

  'join.title': 'Покана за домакинство',
  'join.checking': 'Поканата се проверява…',
  'join.signIn': 'Влез в профила си, за да видиш кое е домакинството и кой те кани. И след това можеш да откажеш.',
  'join.text': 'Кани те „{invitedBy}“. Домакинство: „{name}“.',
  'join.effect': 'Ще виждаш и променяш списъците, магазините и наличностите му. Членовете му ще виждат името ти: {name}.',
  'join.title.business': 'Покана за фирма',
  'join.signIn.business': 'Влез в профила си, за да видиш коя е фирмата и кой те кани. И след това можеш да откажеш.',
  'join.text.business': 'Кани те „{invitedBy}“. Фирма: „{name}“.',
  'join.effect.staff': 'Ще продаваш и произвеждаш там. Няма да виждаш цени. Другите ще виждат името ти: {name}.',
  'join.join': 'Присъедини се',
  'join.notNow': 'Не сега',
  'join.invalid': 'Тази покана не е валидна. Може да е изтекла, оттеглена или изчерпана. Поискай нова.',
  'join.notHere': 'Тук няма профили, затова поканата не може да се използва.',

  'amount.quantity': 'Количество',
  'amount.unit': 'Мерна единица',
  'amount.decimals': 'Въведи число с най-много 3 знака след запетаята.',
  'amount.tooSmall': 'Въведи число, по-голямо от 0.',

  'unit.pcs': { one: 'бр.', other: 'бр.' },
  'unit.g': 'г',
  'unit.kg': 'кг',
  'unit.ml': 'мл',
  'unit.l': 'л',

  'edit.save': 'Запази',
  'edit.unsaved': 'Да се запазят ли промените?',
  'edit.unsaved.back': 'Обратно',
  'edit.unsaved.discard': 'Не запазвай',

  'update.ready': 'Има нова версия на {name}.',
  'update.later': 'По-късно',
  'update.reload': 'Презареди',
} as const satisfies Translation<typeof english>;
