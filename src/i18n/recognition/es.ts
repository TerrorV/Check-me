import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Escanear ticket o carrito',
  'recognition.close': 'Cerrar',

  'recognition.shelf.open': 'Buscar en el estante',
  'recognition.shelf.hint': 'Haz una foto del estante. Lo que se vea de tu lista quedará marcado. Acércate lo suficiente para distinguir los envases.',
  'recognition.shelf.privacy':
    'La foto y los nombres de tu lista se envían al servidor y al servicio que reconoce las fotos para él. Allí la foto no se guarda, y este dispositivo la olvida cuando cierras esta pantalla. Los productos los tachas tú.',
  'recognition.shelf.looking': {
    one: 'Buscando {count} producto en el estante… Tarda unos 10 segundos.',
    other: 'Buscando {count} productos en el estante… Tarda unos 10 segundos.',
  },
  'recognition.shelf.photo': 'Foto del estante',
  'recognition.shelf.larger': 'Ampliar la foto',
  'recognition.shelf.smaller': 'Reducir la foto',
  'recognition.shelf.found': {
    one: 'Está marcado {count} producto de tu lista.',
    other: 'Están marcados {count} productos de tu lista.',
  },
  'recognition.shelf.maybeMore': 'Puede haber más en sitios sin marca.',
  'recognition.shelf.list': 'Vistos en la foto',
  'recognition.shelf.show': 'Mostrar {name} en la foto, número {number}',
  'recognition.shelf.marks': { one: '{count} marca en la foto', other: '{count} marcas en la foto' },
  'recognition.shelf.mark': 'Número {number}: {name}',
  'recognition.shelf.mark.place': 'marca {place} de {count}',
  'recognition.shelf.mark.unsure': 'no es seguro',
  'recognition.shelf.mark.ticked': 'tachado',
  'recognition.shelf.notSeen': 'Aquí no se ve: {names}.',
  'recognition.shelf.others': { one: '{count} más', other: '{count} más' },
  'recognition.shelf.nothing': 'En esta foto no se ve nada de tu lista. Haz otra, más de cerca o del estante siguiente.',
  'recognition.shelf.nothingLeft': 'En esta lista no queda nada por comprar, así que no hay nada que buscar.',
  'recognition.shelf.discard': 'Tendrías que hacerla otra vez. Lo que ya has tachado sigue tachado.',

  'recognition.setup.wait': 'Un momento…',
  'recognition.setup.signIn': 'Las fotos se reconocen para un hogar, así que primero inicia sesión. Después volverás a esta lista.',
  'recognition.setup.nobody': 'Ahora mismo nadie puede iniciar sesión aquí, así que no se pueden reconocer fotos.',
  'recognition.setup.household':
    'Las fotos se reconocen para un hogar. Crea uno: puedes ser su único miembro e invitar a otras personas más tarde. Si alguien te ha invitado al suyo, abre esa invitación.',
  'recognition.setup.along': 'Esta lista pasará a ese hogar.',
  'recognition.setup.into':
    'Esta lista solo está en este dispositivo. Pasará a «{household}» y todos sus miembros podrán verla y cambiarla.',
  'recognition.setup.which':
    'Esta lista solo está en este dispositivo. Elige a qué hogar pasará; todos sus miembros podrán verla y cambiarla.',
  'recognition.setup.listName': 'Lista de la compra',
  'recognition.setup.key': 'Solo falta una cosa: una clave para {engine}, el servicio que reconoce las fotos.',
  'recognition.setup.key.save': 'Guardar y comprobar',
  'recognition.setup.ownKey': 'Usar mi propia clave',
  'recognition.setup.included': 'Usar lo incluido',
  'recognition.setup.check':
    'El reconocimiento de fotos aún no funciona. Comprueba que haya una clave, que los tickets y los carritos estén activados y que no se haya alcanzado ningún límite de este mes.',
  'recognition.setup.ask': 'Pregunta a {names}.',
  'recognition.setup.shelf': 'La búsqueda de productos en un estante aún no está activada.',
  'recognition.setup.shelf.model':
    'Las fotos de estantes las reconocerá el modelo {model}. Una foto así puede costar más que la de un ticket. En los ajustes puedes elegir otro modelo.',
  'recognition.setup.shelf.on': 'Activar',
  'recognition.setup.shelf.notIncluded': 'La búsqueda de productos en un estante no forma parte de lo incluido aquí.',
  'recognition.setup.shelf.admin':
    'Aquí la búsqueda de productos en un estante no está configurada. Quien administra el servidor puede elegir un modelo para ella con la clave de administrador.',
  'recognition.setup.connect':
    'Las fotos las reconoce el servidor que guarda tu inventario. Este dispositivo aún no sabe cómo conectarse con él.',
  'recognition.setup.connection': 'Dirección y clave',
  'recognition.setup.admin':
    'Aquí el reconocimiento de fotos no está configurado o se ha alcanzado su límite mensual. Quien administra el servidor puede cambiarlo con la clave de administrador.',

  'recognition.mode.item': 'Producto',
  'recognition.mode.receipt': 'Ticket',
  'recognition.mode.cart': 'Carrito',
  'recognition.mode.shelf': 'Estante',
  'recognition.hint': 'Un producto, un ticket o un carrito lleno. Acércate lo suficiente para que se pueda leer.',
  'recognition.take': 'Hacer una foto',
  'recognition.choose': 'Elegir una foto',
  'recognition.another': 'Otra foto',
  'recognition.fromCamera': 'Foto de la cámara',
  'recognition.fromDevice': 'Foto de este dispositivo',
  'recognition.privacy':
    'La foto se envía al servidor y al servicio que reconoce las fotos para él. No se guarda. Nada cambia en la lista hasta que confirmes.',

  'recognition.camera.picture': 'Imagen de la cámara',
  'recognition.camera.starting': 'Encendiendo la cámara…',
  'recognition.camera.taking': 'Haciendo la foto…',
  'recognition.camera.light': 'Linterna',
  'recognition.camera.privacy': 'Qué pasa con la foto',
  'recognition.camera.refused':
    'La cámara está bloqueada para esta página. Para permitirla, toca el icono junto a la dirección, o abre los ajustes de la aplicación instalada, y permite la cámara. Después vuelve a abrir esta pantalla.',
  'recognition.camera.missing': 'No se ha encontrado ninguna cámara. En su lugar puedes elegir una foto.',
  'recognition.camera.failed': 'La cámara no se ha encendido. Puede que la esté usando otra aplicación.',
  'recognition.camera.stopped': 'La cámara se ha parado.',

  'recognition.shrinking': 'Reduciendo la foto…',
  'recognition.looking': 'Reconociendo la foto… Puede tardar un minuto.',
  'recognition.applying': 'Actualizando la lista…',

  'recognition.nothing': 'No se ha encontrado ningún producto en esta foto. Prueba con otra, más de cerca y con más luz.',
  'recognition.notPhoto': 'Este archivo no se puede leer como foto. Elige una imagen JPEG, PNG o WebP.',
  'recognition.lost': 'La foto no llegó porque la página se volvió a cargar mientras tanto. Haz o elige la foto otra vez.',
  'recognition.discard.title': '¿Descartar esta foto?',
  'recognition.discard.text': 'Todavía no se ha pasado nada de ella a la lista.',
  'recognition.discard': 'Descartar',
  'recognition.failure.tooLarge':
    'La foto es demasiado grande para el servidor, aunque se ha reducido. Quien administra el servidor puede aumentar el tamaño permitido.',
  'recognition.failure.unreadable': 'El servidor no puede leer esta foto. Prueba con otra.',
  'recognition.failure.tooMany': 'Demasiadas fotos en poco tiempo. Espera un minuto y vuelve a intentarlo.',
  'recognition.failure.off': 'El reconocimiento de fotos está desactivado en el servidor.',
  'recognition.failure.noAnswer': 'El reconocimiento no ha dado una respuesta útil. Vuelve a intentarlo o haz una foto más nítida.',
  'recognition.failure.tooSlow': 'El reconocimiento ha tardado demasiado. Vuelve a intentarlo o haz una foto con menos cosas.',

  'recognition.failure.limitReached':
    'Se ha alcanzado el límite mensual del reconocimiento de fotos. Volverá a funcionar el mes que viene, o con un límite más alto en los ajustes del reconocimiento.',
  'recognition.failure.totalReached':
    'Este servidor ya ha reconocido todas las fotos que incluye para este mes. Seguirá el mes que viene, o enseguida con una clave propia del hogar.',
  'recognition.failure.noEngine':
    'El reconocimiento no está configurado para este tipo de foto. Se puede cambiar en los ajustes del reconocimiento.',
  'recognition.failure.noKey': 'El reconocimiento de fotos no tiene clave API. Se introduce en los ajustes del reconocimiento.',
  'recognition.failure.keyRefused':
    'El proveedor del reconocimiento no acepta la clave API. En los ajustes del reconocimiento se puede introducir otra.',
  'recognition.failure.noCredit':
    'La cuenta que paga el reconocimiento no tiene saldo o ha llegado a su límite de gasto. Su titular puede cambiarlo en la web del proveedor.',
  'recognition.failure.refused': 'El proveedor del reconocimiento ha rechazado esta foto. Prueba con otra.',
  'recognition.failure.unreachable': 'No se puede conectar con el reconocimiento o está saturado. Inténtalo más tarde.',
  'recognition.failure.serviceKey':
    'El servidor no tiene permiso para usar el reconocimiento de fotos. Solo puede corregirlo quien administra el servidor.',
  'recognition.failure.internal': 'El reconocimiento de fotos tiene un problema en este momento. Inténtalo más tarde.',
  'recognition.failure.badRequest':
    'El reconocimiento de fotos no ha podido usar esta petición. Puede que su versión no sea la que necesita esta aplicación.',
  'recognition.failure.notFound': 'El reconocimiento de fotos no conoce esta petición. Puede que sea una versión antigua.',
  'recognition.failure.notAllowed':
    'El reconocimiento de fotos no permite esta petición. Puede que su versión no sea la que necesita el servidor.',

  'recognition.check': '¿Es correcto?',
  'recognition.ask': 'Para aclarar',
  'recognition.question': '¿«{seen}» corresponde a «{name}» de la lista?',
  'recognition.remembered': 'Tu respuesta se recordará para todo el hogar.',
  'recognition.yes': 'Sí',
  'recognition.no': 'No',
  'recognition.tick': 'Para tachar',
  'recognition.add': 'Para añadir como comprados',
  'recognition.confirm': 'Confirmar ({count})',
  'recognition.seen': 'En la foto: {seen}',
  'recognition.unsure': 'No es seguro que sea este producto.',
  'recognition.notOnList': 'Ya no está en la lista.',
  'recognition.tickedMeanwhile': 'Mientras tanto se ha tachado.',
  'recognition.alreadyDone': 'Ya está entre los tachados. Márcalo aquí solo si lo has comprado otra vez.',
  'recognition.change': 'Cambiar {name}',
  'recognition.addInstead': 'Añadir como comprado',
  'recognition.twice': 'Aquí «{name}» está marcado dos veces.',

  'recognition.settings.title': 'Reconocimiento de fotos',
  'recognition.settings.open': 'Ajustes del reconocimiento',
  'recognition.settings.back': 'Volver a los ajustes del inventario',
  'recognition.settings.toHousehold': 'Volver al hogar',
  'recognition.settings.look': 'Ver si funciona',
  'recognition.settings.adminIntro':
    'Estos ajustes deciden adónde van las fotos y quién paga, por eso tienen su propia clave: la clave de administrador de RecognitionService.',
  'recognition.settings.adminKey': 'Clave de administrador',
  'recognition.settings.adminHelp': 'No se guarda. Tendrás que escribirla cada vez que abras esta pantalla.',
  'recognition.settings.adminMissing': 'Escribe la clave de administrador.',
  'recognition.settings.adminRefused': 'Esta clave de administrador no es válida. Escribe la correcta.',
  'recognition.settings.continue': 'Continuar',
  'recognition.settings.loading': 'Cargando los ajustes',

  'recognition.settings.about': 'Antes de introducir una clave',
  'recognition.settings.aboutBill':
    'Paga el titular de la clave API: el proveedor, por ejemplo Anthropic en el caso de Claude, le cobra cada foto.',
  'recognition.settings.aboutLimit':
    'Fija antes un límite de gasto en la web del proveedor. Solo el proveedor puede frenar de verdad el gasto; los límites de esta pantalla usan una estimación.',
  'recognition.settings.aboutPhotos':
    'Cada foto se envía a ese proveedor, junto con los nombres de los productos que quedan por comprar. Un ticket puede contener datos personales.',
  'recognition.settings.aboutLogin': 'Tiene que ser una clave API. Una cuenta o suscripción de Claude no sirve aquí.',

  'recognition.settings.engines': 'Motores',
  'recognition.settings.noEngines': 'RecognitionService no ofrece ningún motor. Los motores se añaden en su configuración.',
  'recognition.settings.key.none': 'Todavía no hay clave.',
  'recognition.settings.key.notNeeded': 'Sin clave. Este motor funciona sin ella.',
  'recognition.settings.key.set': 'Clave terminada en {last4}, introducida el {when}.',
  'recognition.settings.key.setShort': 'Clave introducida el {when}.',
  'recognition.settings.key.configured': 'Clave terminada en {last4}, de la configuración de RecognitionService.',
  'recognition.settings.key.configuredShort': 'Clave de la configuración de RecognitionService.',
  'recognition.settings.key.enter': 'Introducir clave',
  'recognition.settings.key.replace': 'Cambiar clave',
  'recognition.settings.key.field': 'Nueva clave API',
  'recognition.settings.key.help': 'Se envía a RecognitionService y no se guarda en este navegador. Nadie podrá volver a leerla aquí.',
  'recognition.settings.key.missing': 'Escribe la clave API.',
  'recognition.settings.key.wrong': 'Una clave API es una sola palabra sin espacios, con letras latinas, cifras y signos. Cópiala de nuevo.',
  'recognition.settings.key.save': 'Guardar clave',
  'recognition.settings.key.saved': 'Clave guardada. Pruébala para ver si funciona.',
  'recognition.settings.key.remove': 'Quitar clave',
  'recognition.settings.key.removeTitle': '¿Quitar la clave de {engine}?',
  'recognition.settings.key.removeEffect': 'Las fotos que usan {engine} no se reconocerán hasta que vuelva a tener una clave.',
  'recognition.settings.key.removeAtProvider': 'La clave en sí sigue siendo válida. Para anularla del todo, bórrala en la web del proveedor.',
  'recognition.settings.key.removed': 'Clave quitada.',

  'recognition.settings.test': 'Probar',
  'recognition.settings.test.running': 'Probando. Puede tardar un minuto…',
  'recognition.settings.test.hint': 'La prueba es una pequeña llamada real y no cuesta casi nada.',
  'recognition.settings.test.ok': 'Funciona: {engine} ha respondido.',
  'recognition.settings.test.keyRefused': 'El proveedor no acepta esta clave. Comprueba que la has copiado entera y que todavía existe.',
  'recognition.settings.test.noCredit': 'La clave es válida, pero su cuenta no tiene saldo o ha llegado a su límite de gasto.',
  'recognition.settings.test.noModel': 'El proveedor no conoce el modelo elegido o esta clave no puede usarlo. Elige otro modelo.',
  'recognition.settings.test.unreachable': 'No se ha podido conectar con el proveedor o ha respondido con un error. Inténtalo más tarde.',
  'recognition.settings.test.rateLimited': 'El proveedor recibe demasiadas peticiones de esta cuenta. Espera un minuto y vuelve a probar.',
  'recognition.settings.test.noKey': 'No hay ninguna clave que probar. Introduce una primero.',
  'recognition.settings.test.other': 'La prueba ha fallado: {code}.',

  'recognition.settings.choices': 'Motor para cada tipo de foto',
  'recognition.settings.off': 'Desactivado',
  'recognition.settings.allOff': 'Si todos están desactivados, no se reconoce ninguna foto.',
  'recognition.settings.limits': 'Límites al mes',
  'recognition.settings.limitsHelp': 'Para todos en conjunto. Deja el campo vacío si no quieres límite; 0 detiene todas las fotos.',
  'recognition.settings.photoLimit': 'Fotos',
  'recognition.settings.photoLimitWrong': 'Escribe un número entero, 0 o más.',
  'recognition.settings.costLimit': 'Coste estimado',
  'recognition.settings.costLimitWrong': 'Escribe 0 o más, con 2 decimales como máximo.',
  'recognition.settings.save': 'Guardar selección',
  'recognition.settings.saved': 'Guardado. Se aplica a partir de la próxima foto.',

  'recognition.settings.usage': 'Este mes ({month})',
  'recognition.settings.usageOnly': 'Este mes',
  'recognition.settings.photos': { one: '{count} foto', other: '{count} fotos' },
  'recognition.settings.cost': 'Coste estimado: {cost}',
  'recognition.settings.costUnknown': 'Coste estimado: desconocido',
  'recognition.settings.costNote': 'Es una estimación, no una factura. El importe real solo lo sabe el proveedor.',
  'recognition.settings.withoutCost': {
    one: 'El coste de {count} foto no se conoce y no está incluido.',
    other: 'El coste de {count} fotos no se conoce y no está incluido.',
  },
  'recognition.settings.limitReached': 'Se ha alcanzado el límite mensual. No se reconocerá ninguna foto hasta el mes que viene o hasta que subas el límite.',

  'recognition.settings.failure.notFound': 'RecognitionService ya no tiene este motor. Actualiza la pantalla.',
  'recognition.settings.failure.badRequest':
    'RecognitionService no lo ha aceptado. Puede que hayan cambiado sus motores o modelos: actualiza la pantalla e inténtalo de nuevo.',
  'recognition.settings.failure.tooLarge': 'Lo que has escrito es demasiado largo para RecognitionService. Comprueba que has copiado solo la clave.',
  'recognition.settings.failure.unsupported': 'RecognitionService no puede leer lo que envía esta aplicación. Puede que sea otra versión.',
  'recognition.settings.failure.noService': 'InventoryService no tiene configurado ningún RecognitionService, así que aquí no hay nada que elegir.',
  'recognition.settings.failure.unreachable': 'InventoryService no puede conectar con RecognitionService. Comprueba que esté en marcha.',
  'recognition.settings.failure.badAnswer': 'InventoryService no puede leer la respuesta de RecognitionService. Puede que sea otra versión.',
  'recognition.settings.failure.timeout': 'RecognitionService no ha respondido a tiempo. Inténtalo de nuevo.',
  'recognition.settings.failure.stale': 'Puede que lo que ves aquí ya no esté actualizado.',

  'recognition.included.left': {
    one: 'Queda {count} de las {photos} fotos incluidas este mes.',
    other: 'Quedan {count} de las {photos} fotos incluidas este mes.',
  },
  'recognition.included.usedUp': 'Se han agotado las fotos incluidas de este mes. El mes que viene habrá nuevas.',
  'recognition.included.paid': 'Un plan de pago tiene más fotos.',
  'recognition.included.unavailable': 'El reconocimiento de fotos no se puede usar en este momento. Inténtalo más tarde.',
  'recognition.included.ownKey': 'Con una clave propia puedes seguir enseguida.',
  'recognition.included.askOwner': 'Un propietario del hogar puede introducir una clave propia y seguir enseguida.',
  'recognition.own.left': {
    one: 'Queda {count} foto este mes hasta el límite que has fijado.',
    other: 'Quedan {count} fotos este mes hasta el límite que has fijado.',
  },
  'recognition.own.noKey': 'El reconocimiento de fotos aún no funciona: necesita una clave.',
  'recognition.own.allOff': 'El reconocimiento está desactivado para todos los tipos de foto. Puedes cambiarlo en «Más».',
  'recognition.key.which': 'Cómo se reconocen las fotos',
  'recognition.key.included': 'Incluido',
  'recognition.key.included.help': 'No hay que configurar nada. Tu plan determina cuántas fotos hay cada mes.',
  'recognition.key.own': 'Mi propia clave',
  'recognition.key.own.help':
    'Introduces una clave de un proveedor, por ejemplo Anthropic. El proveedor te cobra cada foto y no hay más límite que el tuyo.',
  'recognition.key.notYet':
    'Por ahora las fotos se reconocen con lo incluido. Tu clave lo sustituirá en cuanto la introduzcas y se compruebe aquí.',
  'recognition.key.from': '¿De dónde sale una clave?',
  'recognition.key.claude.account': 'Para Claude, crea una cuenta en Claude Console, la web del proveedor Anthropic.',
  'recognition.key.claude.open': 'Abrir Claude Console',
  'recognition.key.claude.credit': 'Añade allí algo de saldo. Con él se pagan las fotos.',
  'recognition.key.claude.create': 'Crea allí una clave API, cópiala e introdúcela aquí.',
  'recognition.key.other':
    'Las claves de otro servicio están en la web de su proveedor: crea allí una cuenta y una clave API, y cópiala. Quien administra este servidor puede decirte qué proveedor es.',
  'recognition.more': 'Más: modelos y límites',
  'recognition.model.about': 'El modelo es el programa que mira la foto. No hace falta que cambies nada aquí.',
  'recognition.model.compare':
    'Uno más barato basta para la mayoría de los tickets y productos sueltos. Si en las fotos de un carrito lleno o de un estante faltan cosas, elige uno mejor para ellas.',
  'recognition.model.cheaper': 'más barato',
  'recognition.model.carts': 'mejor con carritos y estantes',
  'recognition.model.dearest': 'el más caro',
  'recognition.household.choices': 'Modelo para cada tipo de foto',
  'recognition.household.notNeeded': 'Sin clave. Este servicio funciona sin ella.',
  'recognition.household.about':
    'Todos en el hogar hacen fotos con esta clave. Los miembros ven si el reconocimiento funciona, pero no la clave ni el coste.',
  'recognition.household.keyHelp': 'Se envía a este servidor y no se guarda en este navegador. Nadie podrá volver a leerla aquí.',
  'recognition.household.noEngines': 'Este servidor no tiene ningún servicio que reconozca fotos. Solo puede añadirlo quien administra el servidor.',
  'recognition.household.works':
    'El reconocimiento de fotos está listo. Las listas de este hogar tienen para ello el botón «Escanear ticket o carrito».',
  'recognition.household.off':
    'El reconocimiento de fotos no funciona en este momento. Puede que aún no esté configurado, que se haya alcanzado el límite mensual o que el servidor no pueda conectar con él. Un propietario del hogar puede comprobarlo.',
  'recognition.household.forOwners': 'Solo los propietarios del hogar ven y cambian la clave, los modelos y los límites.',
  'recognition.household.failure.ownerOnly': 'Solo un propietario del hogar puede ver y cambiar esto.',
  'recognition.household.failure.noService': 'Este servidor no tiene reconocimiento de fotos.',
  'recognition.household.failure.notSetUp':
    'El reconocimiento de fotos no está configurado para hogares en este servidor. Solo puede corregirlo quien administra el servidor.',
  'recognition.household.failure.unreachable':
    'El servidor no puede conectar con el reconocimiento de fotos en este momento. Inténtalo más tarde.',
  'recognition.household.failure.broken':
    'El reconocimiento de fotos tiene un problema en este servidor. Inténtalo más tarde. Si continúa, avisa a quien administra el servidor.',
  'recognition.household.failure.timeout': 'El reconocimiento de fotos no ha respondido a tiempo. Inténtalo de nuevo.',
  'recognition.household.failure.notFound': 'Este servicio ya no está. Actualiza la pantalla.',
  'recognition.household.failure.badRequest':
    'No se ha aceptado. Puede que los servicios o los modelos hayan cambiado: actualiza la pantalla e inténtalo de nuevo.',
  'recognition.household.failure.tooLarge': 'Lo que has escrito es demasiado largo. Comprueba que has copiado solo la clave.',
} as const satisfies Translation<typeof english>;
