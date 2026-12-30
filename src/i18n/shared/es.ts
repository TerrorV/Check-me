import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'app.help': 'Ayuda',
  'app.language': 'Idioma',
  'app.languageFailed': 'No se ha podido cargar el idioma. Comprueba la conexión e inténtalo de nuevo.',

  'nav.label': 'Lugares principales',

  'common.cancel': 'Cancelar',
  'common.name': 'Nombre',
  'common.nameMissing': 'Escribe un nombre.',
  'common.close': 'Cerrar',
  'common.tryAgain': 'Reintentar',
  'common.copyLink': 'Copiar enlace',
  'common.linkCopied': 'Enlace copiado.',
  'common.sendLink': 'Enviar enlace',

  'account.open': 'Cuenta',
  'account.signedInAs': 'Sesión iniciada: {name}',
  'account.signIn': 'Iniciar sesión',
  'account.signIn.cancelled': 'Has cancelado el inicio de sesión.',
  'account.signIn.failed': 'No se ha podido iniciar sesión. Inténtalo más tarde.',
  'account.signOut': 'Cerrar sesión',
  'account.signOut.title': '¿Cerrar sesión?',
  'account.unsent': {
    one: '{count} cambio aún no se ha enviado y se perderá.',
    other: '{count} cambios aún no se han enviado y se perderán.',
  },
  'account.problem.offline': 'No hay conexión con el servidor. Compruébala e inténtalo de nuevo.',
  'account.problem.signedOut': 'Tu sesión ha terminado. Vuelve a iniciarla primero.',
  'account.problem.limited': 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.',
  'account.problem.other': 'No ha funcionado. Inténtalo más tarde.',

  'account.you': '{name} (tú)',
  'account.problem.lastOwner': 'Un hogar necesita un propietario. Haz propietario a otro miembro primero.',
  'account.problem.ownerOnly': 'Solo un propietario puede hacer eso.',
  'account.problem.notStaff': 'El personal no puede hacer eso.',

  'join.title': 'Invitación a un hogar',
  'join.checking': 'Comprobando la invitación…',
  'join.signIn': 'Inicia sesión para ver qué hogar es y quién te invita. Después aún puedes decir que no.',
  'join.text': '«{invitedBy}» te invita al hogar «{name}».',
  'join.effect': 'Verás y cambiarás sus listas, tiendas y existencias. Sus miembros verán tu nombre: {name}.',
  'join.title.business': 'Invitación a un negocio',
  'join.signIn.business': 'Inicia sesión para ver qué negocio es y quién te invita. Después aún puedes decir que no.',
  'join.text.business': '«{invitedBy}» te invita al negocio «{name}».',
  'join.effect.staff': 'Venderás y producirás allí. No ves precios. Los demás verán tu nombre: {name}.',
  'join.join': 'Unirme',
  'join.notNow': 'Ahora no',
  'join.invalid': 'Esta invitación no es válida. Puede haber caducado, haberse retirado o haberse agotado. Pide una nueva.',
  'join.notHere': 'Aquí no hay cuentas, así que la invitación no se puede usar.',

  'amount.quantity': 'Cantidad',
  'amount.unit': 'Unidad',
  'amount.decimals': 'Escribe un número con 3 decimales como máximo.',
  'amount.tooSmall': 'Escribe un número mayor que 0.',

  'unit.pcs': { one: 'ud.', other: 'uds.' },
  'unit.g': 'g',
  'unit.kg': 'kg',
  'unit.ml': 'ml',
  'unit.l': 'l',

  'edit.save': 'Guardar',
  'edit.unsaved': '¿Guardar los cambios?',
  'edit.unsaved.back': 'Seguir editando',
  'edit.unsaved.discard': 'No guardar',

  'update.ready': 'Hay una versión nueva de {name}.',
  'update.later': 'Más tarde',
  'update.reload': 'Recargar',
} as const satisfies Translation<typeof english>;
