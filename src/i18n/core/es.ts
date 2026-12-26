import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'app.help': 'Ayuda',
  'app.language': 'Idioma',
  'app.languageFailed': 'No se ha podido cargar el idioma. Comprueba la conexión e inténtalo de nuevo.',
  'app.newList': 'Lista nueva',
  'app.openList': 'Abrir lista',
  'app.openingList': 'Abriendo la lista',

  'common.cancel': 'Cancelar',
  'common.name': 'Nombre',
  'common.nameMissing': 'Escribe un nombre.',

  'update.ready': 'Hay una versión nueva de {name}.',
  'update.later': 'Más tarde',
  'update.reload': 'Recargar',

  'list.empty': 'No queda nada por comprar.',
  'list.outstanding': 'Por comprar',
  'list.done': 'Tachados',
  'list.doneSection': 'Sección de tachados',
  'list.doneCount': { one: 'Tachado ({count})', other: 'Tachados ({count})' },
  'list.edit': 'Editar {name}',

  'add.title': 'Añadir producto',
  'add.field': 'Añadir o buscar',
  'add.submit': 'Añadir',
  'add.amount': 'Cantidad',
  'add.amountOfNew': 'Cantidad del producto nuevo',
  'add.matches': 'Productos tachados que coinciden',
  'add.putBack': 'Volver a poner en la lista',

  'amount.quantity': 'Cantidad',
  'amount.unit': 'Unidad',
  'amount.decimals': 'Escribe un número con 3 decimales como máximo.',
  'amount.tooSmall': 'Escribe un número mayor que 0.',

  'unit.pcs': { one: 'ud.', other: 'uds.' },
  'unit.g': 'g',
  'unit.kg': 'kg',
  'unit.ml': 'ml',
  'unit.l': 'l',

  'edit.title': 'Editar producto',
  'edit.nameTaken': '«{name}» ya está en la lista.',
  'edit.nameRefused': 'Ese nombre no se puede usar.',
  'edit.remove': 'Quitar',
  'edit.save': 'Guardar',

  'openList.title': 'Abrir una lista',
  'openList.share': 'Comparte esta lista:',
  'openList.qr': 'Código QR con el enlace de esta lista',
  'openList.qrHint': 'Escanea el código con otro móvil para abrir la lista en él.',
  'openList.field': 'ID o enlace de la lista',
  'openList.invalid': 'Eso no es el ID ni el enlace de una lista.',
  'openList.open': 'Abrir',
} as const satisfies Translation<typeof english>;
