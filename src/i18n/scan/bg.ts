import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'scan.open': 'Отметни със сканиране',
  'scan.title': 'Сканирай баркод',
  'scan.close': 'Затвори',

  'scan.number': 'Баркод',
  'scan.useNumber': 'Въведи',
  'scan.numberIncomplete': 'Въведи всичките 8, 12 или 13 цифри под баркода.',
  'scan.numberWrong': 'Номерът не е верен. Провери за сгрешена цифра.',

  'scan.picture': 'Картина от камерата',
  'scan.starting': 'Камерата се включва…',
  'scan.aim': 'Насочи камерата към баркод.',
  'scan.light': 'Фенерче',
  'scan.tryAgain': 'Опитай пак',
  'scan.problem.insecure': 'Камерата работи само през HTTPS. Отвори страницата на адреса ѝ с https:// или въведи номера по-долу.',
  'scan.problem.unsupported': 'Този браузър не може да използва камерата. Въведи номера по-долу.',
  'scan.problem.refused':
    'Достъпът до камерата е отказан. Разреши го за този сайт от настройките на браузъра и опитай пак или въведи номера по-долу.',
  'scan.problem.missing': 'Не е намерена камера. Въведи номера по-долу.',
  'scan.problem.failed': 'Камерата не се включи. Може би я използва друго приложение. Опитай пак или въведи номера по-долу.',
  'scan.problem.stopped': 'Камерата спря. Опитай пак или въведи номера по-долу.',
  'scan.problem.reader': 'Четецът на баркодове не се зареди. Провери интернет връзката и опитай пак или въведи номера по-долу.',

  'scan.lookingUp': 'Продуктът се търси…',
  'scan.ticked': 'Отметнати',
  'scan.tickedItem': 'Отметнато: {name}',
  'scan.undo': 'Отмени',
  'scan.undoItem': 'Отмени: {name}',

  'scan.which': 'Кой продукт е това?',
  'scan.barcode': 'Баркод {barcode}.',
  'scan.reason.several': 'Няколко продукта са с този баркод.',
  'scan.reason.undone': 'Отмятането на „{name}“ беше отменено.',
  'scan.reason.done': '„{name}“ вече е сред отметнатите.',
  'scan.reason.new': 'Този продукт е нов.',
  'scan.reason.notOnList': '„{name}“ не е в списъка.',
  'scan.choices': 'За купуване',
  'scan.addTitle': 'Няма го в списъка? Добави го като купен',
  'scan.add': 'Добави като купен',
  'scan.skip': 'Пропусни',
  'scan.credit': 'Данни за продукта:',
} as const satisfies Translation<typeof english>;
