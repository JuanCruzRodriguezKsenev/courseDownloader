# Testing

**Estado actual: suite real y en crecimiento** (los números exactos, en la tabla de baseline de abajo). Existe `package.json` con Vitest + jsdom como devDependencies. Cubierto hoy: la lógica pura (`core/util/texto.ts` y `core/util/reintentos.ts`, repartidos desde `shared/utils.js` en la Fase 6a — los tests de texto sobrevivieron sin tocar una aserción, que es para lo que estaban, y los de reintentos dejaron de stubear el global `Conexion` para inyectarle una sonda), el daemon de conexión (`core/conexion/conexion.ts` — desde la Fase 5b sin mocks de `chrome.*`: dos instancias reales sobre `AlmacenamientoEnMemoria` ejercitan el espejado popup↔SW de verdad; desde su mudanza a `core/` el 2026-08-03 tampoco nombra el portal real, porque la URL de sondeo se le inyecta), el cliente del backend (`core/backend/bunClient.ts`, primer test en TypeScript), el historial de fallos (`core/historial/historialFallos.ts`, ya sin mocks de `chrome.*`: usa el adaptador en memoria del puerto), la maquinaria de estado del popup (`core/estado/appState.ts` — **estrenó cobertura en la Fase 5b**: antes tenía cero, porque los tests del popup mockean `globalThis.AppState` entero y nunca la ejercitaban; hoy corre contra `AlmacenamientoEnMemoria` y, desde el 2026-08-03, también su IPC contra `MensajeriaEnMemoria` — sin un solo mock de `chrome.*`. Ojo con un detalle que este archivo dejó documentado: el adaptador en memoria vence a los 0ms por defecto, así que el test del **timeout de rescate** construye uno con plazo largo; si no, el puerto rechazaría primero y el test verificaría el otro camino sin que se note), las features/islas del popup ya extraídas (`popup/features/serverConnection.js`, `queue.js`, `filters.js`, `faceta.js`, y las islas Preact `conexionHeader`/`onboarding`/`rutaDisco`/`bannerConexion`/`listaClases`/`campanita`), y de `core/hls/hlsEngine.ts` tanto las funciones puras (parseo/resolución M3U8) como el **pool de 6 workers** `compilarTranscodificacionStream` (concurrencia, AES, streaming turbo/blob, aborts en cascada, y el path de reintento 4xx del bug 400), más los handlers IPC de `background.js` y **la cola entera** (`core/cola/`: el bucle, el estado de sesión y el espejo de progreso). **El bucle de descarga y el auto-heal ya NO están sin cubrir** (2026-08-03): `background.test.js` los caracteriza —y desde la Fase 6b construye el procesador real en vez de stubearlo— — camino feliz, orden FIFO por `fechaEncolado`, progreso con telemetría, el salto de clase por rechazo 4xx (bug 400), la pausa por sesión (sin alarma) vs. la pausa por servidor caído (con alarma), la cancelación del usuario, el frenado suave y las cuatro ramas de la alarma de auto-heal. Lo único que queda a verificación manual/e2e es el núcleo de `popup.js` aún sin extraer (init + wiring + orquestación de scraping/render), que ADR-0005 define como no-extraíble (ver `docs/contributing.md`).

**Lo que sumó el corte 7** (el segundo portal, 2026-08-07): las credenciales por portal (`core/estado/credencialesPortal.ts`, sobre el adaptador en memoria) y el adaptador entero de `sitio/anatomy-by-chris/` — el parser, el `resolverManifiesto` con sus tres `fetch` stubeados, y **el scraper contra el HTML REAL del portal** (`__fixtures__/listado-modulo.html`, 11 KB recortados de las páginas guardadas: se conservaron el markup de las filas tal cual y se vaciaron los `d=` de los `<path>` de los íconos). Ese fixture no es un lujo: las cuatro trampas de ese portal —el `innerText` envenenado por los `<title>` de los íconos, las flechas de navegación que parecen clases, las filas de texto sin video y el `<aside>` de Perfil que gana un `querySelector('aside')`— son exactamente lo que un doble escrito por quien escribió el scraper **no** reproduciría, así que un DOM inventado pasaría los tests con un scraper roto. Y el corte estrenó de paso lo que hasta ahora sólo tenía dobles: que los dos `esPaginaDelSitio` sean **disjuntos** (`sitio/registro.test.ts`) ya se afirma con dos portales de verdad. **Lo que ese fixture sigue sin poder ver es que `escanearListado` sea serializable y autocontenida** — acá corre importada, con su módulo entero disponible; en producción la serializa `chrome.scripting.executeScript`. Eso sólo lo detecta el navegador.

**Lo que cambió con el escaneo por API (cortes 1 a 5, 2026-08-07)**, y lo primero es una **pérdida
que conviene tener presente**: `sitio/anatomy-by-chris/scraper.test.js` **dejó de correr contra el
HTML real**. No es un descuido — el escaneo ya no lee el DOM, así que un fixture de HTML no
probaría nada—, pero con eso se fue la única observación real de ese portal que existía sin abrir
el navegador. El fixture queda versionado porque sigue documentando el DOM, y ya no lo lee nadie.
En su lugar el test corre contra un doble de `/v1/navigation` recortado del crudo medido.

Lo que se ganó a cambio: las 7 colisiones reales de títulos entre módulos están fijadas una por una
(`core/cola/identidadClase.test.ts`), el override de carpeta y su saneo tienen su bloque
(`popup/features/queue.test.js`), la escalera de calidad real de cinco escalones prueba que la
elección es **por rango y no por igualdad** —incluido el caso de que el CDN saque el escalón del
tope—, y la rama del adjunto en el bucle afirma lo que más importa de ella: que **no toca el motor
HLS**. El módulo nuevo `descargarAdjunto.js` tiene sus propios tests, casi todos sobre **cómo viene
tipado cada error**, que es lo que decide entre saltear una clase y pausar la cola.

**Y hay dos cosas que estos tests no pudieron ver, y por eso el navegador sigue siendo
obligatorio**: que una función `async` inyectada por `executeScript` resuelva (riesgo R2), y **cómo
nombra el backend Bun un archivo que no viene fragmentado** (riesgo R9) — es otro repo, y si le
agrega `.mp4` a un PDF el archivo queda `… .pdf.mp4`.

## Baseline de las verificaciones

**Este doc es el hogar canónico de estos números** (convención DRY, ver `docs/adr/0007-dry-docs-canonical-homes.md`): `AGENTS.md` y el resto apuntan acá en vez de repetirlos. Si agregás tests o un archivo nuevo, el número se actualiza **acá**, en el mismo cambio.

| Verificación | Baseline esperado |
|---|---|
| `pnpm test` | **98 archivos, 1499 tests**, todo en verde (con `--exclude '.worktrees/**'`) |
| `pnpm run lint` | **0 errores, 0 warnings** |
| `pnpm exec tsc --noEmit` | sin salida (limpio) |
| `pnpm run build` | compila a `.output/chrome-mv3/` |

**De dónde sale el 1499** (2026-11-19, plan 44, Histología: microfotografías ordenadas con nombres del sitio): los 1470 de abajo más **+29** tests y **+1 archivo** nuevo: **+8** en `core/destino/propuesta.test.ts` (`destinoSugerido`: precedencia, inválidos, sin curso, sin regresión), **+2** en `core/destino/vistas.test.ts` (ida y vuelta sin escribir por archivo), **+2** en `popup/features/destino.test.js` (viaja en `estadoDestino` y `curso-visto`), **+6** en `sitio/sites-histologia/fichaMd.test.js` (panel completo, MH 016x y Spleen literales, `nombreSeguro`, `carpetaDeSeccion`), **+3** neto en `completarEscaneo.test.js` (h1 de `slideview`, secciones 01-03, sufijo global) y **+6** en el archivo nuevo `backend/adopcion/olvidar-curso.test.js`; el resto son aserciones sumadas a tests existentes.

**De dónde sale el 1470** (2026-11-19, plan 43, Histología: una ficha por sección): los 1463 de abajo más **+7** tests, sin archivos nuevos, todos en `sitio/sites-histologia/`: `fichaMd.test.js` 13→15 (`titulosConSufijo`, id y `.md` de sección), `descargarAdjunto.test.js` 15→17 (rama `seccion:`, `cortesConEnlace`), `scraper.test.js` 11→12 (una ficha por sección) y `completarEscaneo.test.js` 9→11 (sufijo RN-10). `sitio/inyeccion.test.js` sólo cambia su conteo (20→13 ítems).

**De dónde sale el 1463** (2026-11-19, plan 42, editor sigue la raíz del portal): los 1459 de abajo más **+4** tests en `backend/adopcion/editor.test.js` (raíz de Histología, Classroom sin cambio, aislamiento entre raíces, sin `?curso=`), sin archivos nuevos.

**De dónde sale el 1459** (2026-11-19, plan 41, Histología UNLP): los 1397 de abajo más **+62** tests y **+6 archivos** nuevos, todos en `sitio/sites-histologia/`:
- **+58** en esa carpeta: `fichaMd.test.js` (13), `descargarAdjunto.test.js` (15), `scraper.test.js` (11), `completarEscaneo.test.js` (9), `config.test.js` (8) y `parserTitulos.test.js` (2).
- **+1** en `sitio/registro.test.ts` (resolución de la cátedra sin pisar a Mate C).
- **+3** en `sitio/inyeccion.test.js`: el escaneo en JSDOM limpio (prueba que el scraper es autocontenido) y 2 por iteración de `Sitios.todos()`.
- `backend/destino/portales.test.js` sólo cambia sus conteos (8→9 y 6→7).

**De dónde salía el 1397** (2026-10-14, plan 40, choques de nombre sin rebote): los 1393 de abajo más **+4** tests, sin archivos nuevos: **+3** en `core/destino/propuesta.test.ts` (AC-15, RN-16b: dos y tres ítems iguales, e ítem fijo en el índice) y **+1** neto en `backend/destino/escritura.test.js` (el test D-7 pasa a dos de AC-16, RN-16c: `_2` y `_3`). En `core/destino/decidir.test.ts` el test de rechazo pasa a «renombrar», sin cambio de cuenta.

**De dónde salía el 1393** (2026-10-14, integración de los planes 35-36 con el 37 y el 38): los 1386 de abajo más **+7** tests del plan 37 (el 38 sólo sumó casos al humo); 91 archivos.

**De dónde salía el 1341 (rama de main, antes de integrar IDEAS)** (2026-10-14, plan 37, subcarpeta de tema que repite el destino): los 1334 de abajo más **+7** tests, sin archivos nuevos: **+5** en `core/destino/carpetas.test.ts` (`Teorias/Teorias`, con docente, otro destino, tema distinto y `subcarpetaAplica`) y **+2** en `core/destino/vistas.test.ts` (ida y vuelta byte-idéntica y carpeta `Teorias/Teorias` ya guardada con `editable: false`). Más 3 casos de paridad en `humo-editor-indice.js` (AC-14); los 4 humos dan 0 errores.

**De dónde sale el 1386** (2026-10-13, plan 36, correcciones de la revisión del plan 35 - IDEAS): los 1372 de abajo más **+14** tests (sin archivos nuevos):
- **+2** en `sitio/ideas-info/descargarAdjunto.test.js` (GUID en mayúsculas y rechazo de slugs inválidos, RN-5),
- **+12** en `sitio/ideas-info/scraper.test.js` (errores del portal en Material, Secciones, Medioteca, Headers y EnterCourse, orden de secciones, enlace externo y slug inválido, T-1 a T-12).

**De dónde salía el 1372** (2026-10-13, plan 35, IDEAS - LIDI, UNLP): los 1334 de abajo más **+38** tests (+4 archivos nuevos en `sitio/ideas-info/`):
- **+8** en `sitio/ideas-info/config.test.ts` (esPaginaDelSitio, esPortada, claveDeListado, metadatos y aislamiento),
- **+7** en `sitio/ideas-info/descargarAdjunto.test.js` (URLs de material y medioteca, validación de idArchivo, sesión en /login y rechazo 404/410),
- **+3** en `sitio/ideas-info/parserTitulos.test.js` (clasificarCarpeta con COMUN y nombre saneado),
- **+15** en `sitio/ideas-info/scraper.test.js` (escaneo de curso con 33 ítems reales, desduplicación de choques con texto y sufijos, recorrido multicurso, cortes y tope),
- **+2** en `sitio/registro.test.ts` (resolución de IDEAS y aislamiento de /login),
- **+3** en `sitio/inyeccion.test.js` (evaluación JSDOM con fixtures reales de IDEAS sin ReferenceError, más 2 por iteración de Sitios.todos()).

**De dónde salía el 1334** (2026-10-13, plan 32, Kaltura en Moodle Asignaturas): los 1330 de abajo más **+4** tests en `sitio/moodle-asignaturas/scraper.test.js` (AC-5, AC-6, AC-7 y desduplicación RN-17), sin archivos nuevos.

**De dónde sale el 1330** (2026-10-10, plan `34 - Correcciones de la verificacion del plan 31`, rama `correccion-plan31`): son los 1313 de abajo más **+17** tests (sin archivos nuevos):
- **+1** en `background.test.js` (serialización de `recorrido_evento` en cola de promesas contra carreras en storage, M-4),
- **+1** en `sitio/moodle-ingenieria/scraper.test.js` (silenciamiento de avisos tras `pagehide`, M-4),
- **+1** en `sitio/moodle-ingenieria/scraper.test.js` (extracción de nombres visibles en `/my/` sin `.sr-only` ni «Nombre del curso»),
- **+5** en `sitio/moodle-ingenieria/scraper.test.js` (resolución de extensión real en recursos: 302, HTML con enlace, sin enlace, sin duplicar, y sesión),
- **+5** en `sitio/moodle-asignaturas/scraper.test.js` (misma resolución de extensión real en recursos),
- **+1** en `sitio/sites-matec/scraper.test.js` (asignación de `.md` a accesos de YouTube/Forms/Drive y `.pdf` a PDFs directos/Drive),
- **+3** en `sitio/moodle-ingenieria/config.test.ts`, `sitio/moodle-asignaturas/config.test.ts` y `sitio/moodle-linti/config.test.ts` (`sugerenciaFueraDeListado` en raíz vs páginas escaneables u otro host).

**De dónde salía el 1313** (2026-10-06, plan `31 - Moodle Ingenieria, el sexto portal`, rama `moodle-ingenieria`): son los 1273 de abajo más **+40** tests (+4 archivos nuevos en `sitio/moodle-ingenieria/`):
- **+7** en `sitio/moodle-ingenieria/config.test.ts` (esPaginaDelSitio, esPortada, claveDeListado, metadatos y aislamiento),
- **+7** en `sitio/moodle-ingenieria/descargarAdjunto.test.js` (soporte de 302, folder, sesión expirada /login/ y rechazo 404),
- **+3** en `sitio/moodle-ingenieria/parserTitulos.test.js` (limpieza de sufijo tipo archivo de Moodle),
- **+18** en `sitio/moodle-ingenieria/scraper.test.js` (recorrido de curso individual con RN-4 sección 0, recorrido multicurso desde /my/, carpetas, URLs y cancelación),
- **+2** en `backend/destino/portales.test.js` (moodle-asignaturas, sites-matec y moodle-ingenieria en PORTALES_CON_DESTINO_INDICE y válidos),
- **+2** en `sitio/registro.test.ts` (registro del sexto portal y aislamiento de portadas entre Moodles),
- **+1** en `sitio/inyeccion.test.js` (evaluación JSDOM en node:vm sin ReferenceError para moodle-ingenieria).

**De dónde sale el 1273** (2026-10-06, merge de `marca-resaltador` con `moodle-multicurso`): son los 1250 de abajo (marca) más los **+23** del plan 29, que se miden contra 1239; no hay tests propios del merge.

**De dónde sale el 1250** (2026-10-05, plan `28 - Marca Resaltador, correcciones de la revision`, rama `marca-resaltador`): son los 1248 de abajo más **+2** tests en `core/estado/appState.test.ts` (fila armada sin ráfaga corriendo y respuesta sin campo `rafagaCorriendo` dejan `ráfagaEnCurso` en `false`).

**De dónde salía el 1248** (2026-10-05, plan `27 - Marca Resaltador, interfaz`, rama `marca-resaltador`): son los 1242 de abajo más **+6** tests en `popup/features/listaClases.preact.test.js` (suite de 5 celdas fijas por fila en Disponibles normal, omitida, videollamada, movida, y en Cola con descarga activa y en espera).

**De dónde salía el 1242** (2026-10-05, plan `26 - Marca Resaltador, identidad`, rama `marca-resaltador`): son los 1239 de abajo más **+3** tests en `backend/destino/raizPorDefecto.test.js` (carpeta heredada existe, no existe y home vacío).

**De dónde salía el 1239** (2026-10-05, plan `22 - Lo que está en disco manda`, rama `disco-manda`): son los 1220 de abajo más **+19** tests:

**De dónde salía el 1262** (2026-10-06, plan `29 - Escanear todos los cursos en Moodle (LINTI e Informatica)`, rama `moodle-multicurso`): son los 1239 de abajo más **+23** tests (+1 archivo nuevo `sitio/moodle-recorrido-paridad.test.js`):
- **+2** en `core/estado/recorridoTodos.test.ts` (corte por sesión y texto genérico de corte),
- **+1** en `sitio/moodle-linti/config.test.ts` (esPortada y claveDeListado en /my/),
- **+1** en `sitio/moodle-asignaturas/config.test.ts` (esPortada y claveDeListado en /my/),
- **+1** en `sitio/registro.test.ts` (aislamiento de portadas entre portales Moodle),
- **+9** en `sitio/moodle-linti/scraper.test.js` (recorrido multicurso L:AC-2..AC-11, L:RN-2, cancelación),
- **+8** en `sitio/moodle-asignaturas/scraper.test.js` (recorrido multicurso I:AC-2..AC-8, I:RN-2, cancelación),
- **+1** en el archivo nuevo `sitio/moodle-recorrido-paridad.test.js` (paridad byte a byte del bloque `<recorrido-moodle>`).
- **+2** en `backend/destino/md5.test.js` (concurrencia de cálculo y reintento tras fallo),
- **+3** en `backend/destino/recorrido.test.js` (desempate por mtime más reciente, orden alfabético y filtro por tamaño),
- **+4** en `backend/destino/estado.test.js` (AC-1/AC-8 ciclo de marca movido, AC-2/RN-6 nombre tal cual, AC-9 raíz inaccesible, AC-12 curso desasociado),
- **+2** en `core/destino/decidir.test.ts` (fila 5b y descarte antes de rechazo en AC-10),
- **+3** en `backend/destino/escritura.test.js` (AC-4 id desconocido existente en raíz, AC-10 destino ocupado con md5 en raíz, Trampa 1 exclusión de `.part`),
- **+1** en `popup/features/destino.test.js` (asignación de `c.movido`),
- **+1** en `popup/features/listaClases.preact.test.js` (renderizado de `.chip-movido` y sufijo en title),
- **+2** en `core/destino/vistas.test.ts` (asignación de `movido: true` en `indiceAFilasEditor` e ignorado en `filasEditorAIndice`),
- **+1** en `backend/adopcion/editor.test.js` (AC-3: GET ?modo=indice con archivo movido devuelve ruta/nombre de disco y `movido: true`).
Los 4 scripts de humo (`humo-editor.js`, `humo-editor-indice.js`, `humo-editor-videollamadas-raiz.js`, `humo-editor-filtros-orden.js`) reportan 0 errores.

**De dónde sale el 1220** (2026-10-05, plan `25 - Videollamadas omitidas por defecto y popup al dia con el editor`, rama `videollamadas-omitidas-defecto`): son los 1203 de abajo más **+17** tests (+1 archivo nuevo `popup/features/refrescoEditor.test.js`):
- **+1** en `core/destino/indice.test.ts` (ida y vuelta conserva `videollamadasPermitidas`),
- **+6** en `core/destino/propuesta.test.ts` (suite RN-A de videollamadas omitidas por defecto: ítems (a) a (f)),
- **+4** en `core/destino/vistas.test.ts` (suite RN-B de persistencia de `videollamadasPermitidas` al guardar, actualización de AC-5),
- **+1** en `backend/destino/estado.test.js` (videollamada omitida por defecto en curso asociado),
- **+1** en `popup/features/destino.test.js` (ítem de videollamada omitida bloqueado como 'omitido'),
- **+4** en el archivo nuevo `popup/features/refrescoEditor.test.js` (refresco al volver del editor, consumo de bandera y prevención de doble disparo).
Los 4 scripts de humo (`humo-editor.js`, `humo-editor-indice.js`, `humo-editor-videollamadas-raiz.js`, `humo-editor-filtros-orden.js`) reportan 0 errores.

**Sobre el plan 24** (2026-10-05, plan `24 - Filtros y orden en el editor de adopcion`, rama `editor-filtros-orden`): no agrega tests a la suite de Vitest (el conteo se mantiene en 80 archivos / 1203 tests); sus 16 criterios (AC-1 a AC-16) se ejercitan en el script de humo nuevo en jsdom (`bun backend/adopcion/humo-editor-filtros-orden.js`), sumándose a los humos `humo-editor.js`, `humo-editor-indice.js` y `humo-editor-videollamadas-raiz.js`.

**De dónde sale el 1203** (2026-10-04, plan `23 - Omitir videollamadas en bloque y raiz decidida en el editor`, rama `editor-videollamadas-raiz`): son los 1191 de abajo más **+12** tests (+1 archivo):
- **+11** en el archivo nuevo `core/destino/videollamada.test.ts` (test de deriva contra `scraper.js` de Classroom y suite de `esEnlaceVideollamada` y `claveEsVideollamada` con AC-6),
- **+1** en `core/destino/vistas.test.ts` (test de AC-5 / RN-5: videollamadas omitidas previamente conservan accion omitir y una nueva llega como copiar).
Las interacciones de UI (omisión en bloque, volver a ofrecer, chip 📹, raíz decidida, selector con opción vacía y reglas automáticas AC-1..4, AC-7..13) se ejercitan en el script de humo nuevo en jsdom (`bun backend/adopcion/humo-editor-videollamadas-raiz.js`).

**De dónde sale el 1191** (2026-10-04, merge de `classroom-videollamadas`, plan 12): son los 1185 de abajo más **+6** tests (reconocimiento de videollamadas en `scraper.test.js`, orden y chip en `destino.test.js` y `listaClases.preact.test.js`, y omisión en adopción en `vistas.test.ts`).

**De dónde sale el 1185** (2026-10-04, merge de `loader-tarjetas`): son los 1173 de abajo más **+12** tests: **+11** de cancelar escaneo (`recorridoTodos.test.ts` +4, `scraper.test.js` +4, `loaderDetalle.preact.test.js` +3) y **+1** del loader en tarjetas (contadores en `loaderDetalle.preact.test.js`).

**De dónde sale el 1173** (2026-10-04, plan `21 - Nombres que chocan en cursos sin asociar y al guardar`): Son los 1165 de abajo más **+8** tests:
- **+4** en `core/destino/propuesta.test.ts` (suite de resolución de choques en cursos sin asociar con RN-16 y RN-16a; 16 → 20 tests),
- **+4** en `core/destino/vistas.test.ts` (suite de no congelar nombres que chocan al guardar en `filasEditorAIndice` con RN-14 y normalización de ocupación; 25 → 29 tests).
Las colisiones en el editor sin md5 se ejercitan en el script de humo en jsdom (`bun backend/adopcion/humo-editor-indice.js`).

**De dónde sale el 1165** (2026-10-04, plan `20 - Subcarpeta por tema en la carpeta destino`, Partes I y II): Son los 1140 de abajo más **+25** tests (+1 archivo):
- **+15** en `core/destino/carpetas.test.ts` (suites de `nombreSubcarpetaTema` con AC-5 y temas reservados, y `resolverCarpeta` con AC-1..4 y RN-9; 23 → 38 tests),
- **+7** en `core/destino/vistas.test.ts` (suite de `Subcarpeta por tema` con AC-6..10, sonda de defecto previo sin override y A7; 18 → 25 tests),
- **+3** en el archivo nuevo `backend/adopcion/aplicar.test.js` (suite de CLI `aplicar.js` con AC-16: `temas.tsv` sin columna subcarpeta retrocompatible, con columna `si` hacia `Teorias/<docente>/<Tema>` y con columna `no`).
Las interacciones de UI (casilla por tema, interruptor masivo, herencia, omisión y choques con ruta completa AC-11..15, y paridad AC-14) se ejercitan en el script de humo en jsdom (`bun backend/adopcion/humo-editor-indice.js`).

**De dónde sale el 1140** (2026-10-04, plan `17 - Boton Heredar carpeta en las tarjetas de tema del editor`). Son los 1139 de abajo más **+1** test en `core/destino/vistas.test.ts` (suite de `destinoPropio` vacío que no se persiste en `nuevoCurso.carpetas` al heredar la carpeta del tema P-2; 17 → 18 tests).

**Sobre el plan 19** (2026-10-04, plan `19 - Borrador local del editor en lugar del aviso al cerrar`): no agrega tests a la suite de Vitest (el conteo se mantiene en 78 archivos / 1140 tests); sus 7 aserciones se ejercitan en el script de humo en jsdom (`bun backend/adopcion/humo-editor-indice.js`) cubriendo ausencia de `beforeunload`, debounce de 500 ms, borrado al revertir o guardar, banner interactivo de restauración, descarte por base distinta y tolerancia a `localStorage` inaccesible.


**De dónde sale el 1139** (2026-10-04, plan `16 - Correcciones de los planes 08b-15 contra el codigo`). Son los 1129 de abajo más **+10** tests:
- **+2** en `sitio/sites-matec/descargarAdjunto.test.js` (suite de `drive.usercontent.google.com` con `confirm=t`, `authuser` y codificación de id D-1; 6 → 8 tests),
- **+1** en `sitio/sites-matec/config.test.js` (suite de cobertura de `patronPestañas` y manifiesto D-2; 7 → 8 tests),
- **+2** en `sitio/inyeccion.test.js` (suite de inyección sobre DOM real con JSDOM y fixtures para `sites-matec` y `moodle-asignaturas` D-4; 14 → 16 tests),
- **+3** en `core/destino/vistas.test.ts` (suite de `esMateriaSintacticamenteSegura` y validación en `filasEditorAIndice` D-5; 14 → 17 tests),
- **+1** en `backend/adopcion/editor.test.js` (suite de `POST /api/guardar?modo=indice` con materia nueva segura sin crear carpeta en disco D-5; 9 → 10 tests),
- **+1** en `backend/destino/escritura.test.js` (suite de creación de carpeta de materia inexistente al escribir primer archivo D-5; 11 → 12 tests).

**De dónde sale el 1129** (2026-10-02, plan `15 - Scrapers inyectables autocontenidos en Sites Mate C y Moodle Asignaturas`). Son los 1122 de abajo más **+7** tests en `sitio/inyeccion.test.js` (suite de ejecución en sandbox limpio `node:vm` para los 6 portales y control negativo ante variables libres; 7 → 14 tests).

**De dónde sale el 1122** (2026-10-02, plan `14b - Integracion y registro central de portales`). Son los 1049 de abajo más **+73** tests repartidos en **+12** archivos nuevos:
- **+21** tests en los 4 archivos de `sitio/moodle-linti/` (`config.test.ts` 4, `descargarAdjunto.test.js` 6, `parserTitulos.test.js` 2, `scraper.test.js` 9; plan 10),
- **+21** tests en los 4 archivos de `sitio/sites-matec/` (`config.test.js` 7, `descargarAdjunto.test.js` 6, `parserTitulos.test.js` 2, `scraper.test.js` 6; plan 11),
- **+25** tests en los 4 archivos de `sitio/moodle-asignaturas/` (`config.test.ts` 6, `descargarAdjunto.test.js` 7, `parserTitulos.test.js` 3, `scraper.test.js` 9; plan 13),
- **+3** en `sitio/registro.test.ts` (resolución de URL y disyunción estricta de los 6 portales; 22 → 25 tests),
- y **+3** en `sitio/inyeccion.test.js` (expansión dinámica de serialización de escaneo para los 3 nuevos portales; 4 → 7 tests).

**De dónde sale el 1049** (2026-10-02, plan `09 - Moodle-1 Lo genérico del destino que hoy dice Classroom`). Son los 1034 de abajo más **+15** tests repartidos en **+2** archivos nuevos:
- **+6** en el archivo nuevo `backend/destino/portales.test.js` (suite de `PORTALES_VALIDOS` y `PORTALES_CON_DESTINO_INDICE`, y resolución pura de `resolverRaizDeDestino` con raíces configuradas y defaults D-1/D-2),
- **+4** en el archivo nuevo `core/destino/accesoMd.test.ts` (suite de `accesoADataUri` isomórfica pura para accesos Markdown con URLs complejas, títulos con dos puntos, codificación UTF-8 e igualdad byte a byte D-3),
- **+4** en `core/destino/propuesta.test.ts` (suite de formas de ítem de Moodle en G-4: tema sin tema / ítem sin tema a la raíz con `sinAsignar: false`, id con `/` y espacios con clave estable, resolución de choques con sufijo de publicación RN-16, y prefijo estricto de `sitioId`; 12 → 16 tests),
- y **+1** en `backend/destino/estado.test.js` (suite de Moodle en G-4: `sitio: "moodle-linti"` devuelve pendientes y marca curso `asociado: false` si no figura en el índice; 7 → 8 tests).

**De dónde sale el 1034** (2026-10-02, planes 08d a 08h corte 2c). Son los 1029 de abajo más **+5** tests en editor web y layout (64 archivos / 1034 tests).

**De dónde sale el 1029** (2026-10-01, plan `08b - 2c-3 Resaltado, orden y filtro de temas sin asignar`). Son los 1022 de abajo más **+7** tests:
- **+1** en `popup/features/listaClases.preact.test.js` (suite de FilaClase: nota con `onNotaClick` lleva clase clickable y dispara callback al clickear D-4; 45 → 46 tests),
- **+3** en `popup/features/destino.test.js` (suite de `compararPrioridadDestino` en D-2: antepone ítems con `sinAsignar: true` frente a normales, ordena array flotando sinAsignar primero, y desempata dentro de curso manteniendo sinAsignar arriba; 28 → 31 tests),
- y **+3** en `popup/features/filters.test.js` (suite de filtro Sin asignar en D-3/D-4: filtra exclusivamente clases con `sinAsignar: true`, unión OR de `sin-asignar` con otro estado, y `activarFiltroSinAsignar()` aisla ítems sin asignar y actualiza pills UI; 56 → 59 tests).

**De dónde sale el 1022** (2026-10-01, plan `08 - 2c-2 Asociar desde el popup y cierre del 2c`). Son los 1010 de abajo más **+12** tests:
- **+3** en `core/backend/bunClient.test.ts` (suite de `registrarCursoVisto`: forma del pedido con payload de cursos D-3, error aplicativo devuelto sin lanzar y error de red lanzado; 34 → 37 tests),
- y **+9** en `popup/features/destino.test.js` (suite de `armarVistos` en D-3: portal sin `destinoPorIndice` devuelve null D-1, agrupación por cursoId con omisión y conteo de huérfanas en `sinCurso`, sin clases vacío; suite de `cursoParaEditor` en D-2: portal sin `destinoPorIndice` devuelve null D-1, curso único abre ése D-2, lista de «todos» abre primer curso sin asociar, lista de «todos» asociados abre el primero, clases sin `cursoId` ignoradas, y sin cursos devuelve null; 19 → 28 tests).

**De dónde sale el 1010** (2026-10-01, plan `07 - 2c-1 Editor web sobre el índice real`). Son los 988 de abajo más **+22** tests repartidos en **+2** archivos nuevos:
- **+3** en `core/destino/propuesta.test.ts` (suite de `curso.nombres` en D-3: prefiere `curso.nombres?.[clave]` sobre propuesta si no está descargado, no altera nombre con `renombrarChoques`, y no pisa archivo ya descargado en disco; 8 → 11 tests),
- **+11** en el archivo nuevo `core/destino/vistas.test.ts` (funciones puras para el editor web: `invertirCarpeta` pura y simétrica D-6, `indiceAFilasEditor` con orden y formato, `filasEditorAIndice` con ida y vuelta byte-idéntica D-6, rechazo de cambio de materia en curso ya asociado D-4, preservación de carpetas manuales no editables, omitidos y `curso.nombres`),
- y **+8** en el archivo nuevo `backend/adopcion/editor.test.js` (suite de adopción y modo índice: `GET /api/datos` con y sin `modo=indice`, `vacio: true` sin vistos D-2, `POST /api/guardar` con modificación atómica de índice, 409 con índice ilegible, `POST /api/ensayo` con filas resultantes D-8, y compatibilidad con TSV tradicional).

**De dónde sale el 988** (2026-10-01). Son los 987 de abajo más **+1** test en `sitio/google-classroom/scraper.test.js` (test 5e: ignora enlaces a meet.google.com porque son reuniones efímeras; 42 → 43 tests).

**De dónde sale el 987** (2026-10-01, plan `06 - 2b-6 Cierre del corte 2b`). Son los 981 de abajo más **+6** tests y **+1** archivo nuevo en `backend/adopcion/migrar-omitidos.test.js` (suite de migrar-omitidos: agrega el tema '-' y los omitidos; idempotente con 0 cambios y archivo byte-idéntico; clave_curso desconocido aborta sin escribir; tema que ya tiene carpeta no se pisa; --ensayo no escribe; campos y entradas existentes quedan intactos; 0 → 6 tests).

**De dónde sale el 981** (2026-10-01, plan `05 - 2b-5 Lo que ve el dueño en la lista`). Son los 968 de abajo más **+13** tests:
**+6** en `popup/features/listaClases.preact.test.js` (suite de FilaClase con destino y bloqueos: render sin destino ni bloqueo idéntico al previo, fila con destino mostrando nombre, title con original/ruta y pastilla con dos segmentos D-1, sinAsignar con prefijo ⚠ y clase chip-sin-asignar D-2/AC-9, bloqueo omitido con checkbox disabled y pastilla omitido D-3, bloqueo sin-asociar con checkbox disabled y click inerte RN-2, y resultadoDestino descartado con title «Ya lo tenías» D-6/A3; 39 → 45 tests),
y **+7** en `popup/features/destino.test.js` (suite de notasDeDestino: vacío sin cursos sin asociar ni temas sin asignar, combinación en una línea con ' · ' D-4, plural y singular en cursos y temas, y curso con <b> literal; suite de cardIndiceIlegible: tipo error con icono ⛔ y texto «El archivo no se tocó» D-5, escape seguro de <script> y & U-4, y saltos de línea convertidos a <br>; 12 → 19 tests).

**De dónde sale el 968** (2026-10-01, plan `04 - 2b-4 El curso viaja con cada adjunto y el popup pide el estado al backend`). Son los 945 de abajo más **+23** tests y **+1** archivo nuevo:
**+1** en `sitio/google-classroom/scraper.test.js` (test 5d: los enlaces conservan cursoId, cursoNombre y tema, D-1; 41 → 42 tests),
**+8** en `core/backend/bunClient.test.ts` (suite de destino por índice: seleccionarCarpeta con y sin query portal, indiceDestino con resultado, índice ilegible y fallo de red, estadoDestino con respuesta, índice ilegible y fallo de red; 26 → 34 tests),
**+2** en `popup/features/queue.test.js` (filtrado con puedeBajar en encolarItemsEnCaliente: ítems todos bloqueados no encolan ni cambian estado, y mixtos sólo encolan los permitidos, D-4; 23 → 25 tests),
y **+12** en el archivo nuevo `popup/features/destino.test.js` (suite de aplicarEstadoDestino: portal sin destinoPorIndice sin pedidos D-2, curso asociado con descargados y pendientes, curso sin asociar RN-2, ítem omitido, tema nuevo con sinAsignar AC-9, índice ilegible AC-7, clase en process no se pisa, clase sin cursoId, error de red relanzado, dos cursos en paralelo D-6; bloquearSeleccion D-4; puedeBajar D-4).

**De dónde sale el 945** (2026-10-01, plan `03 - 2b-3 Cola de la extensión baja a destino`). Son los 931 de abajo más **+14** tests:
**+1** en `core/cola/identidadClase.test.ts` (dos ítems que sólo difieren en `destino` son la misma clase, D-1; 21 → 22 tests),
**+1** en `sitio/registro.test.ts` (`destinoPorIndice === true` en Classroom y `undefined` en Ramón Net y Anatomy, D-2; 21 → 22 tests),
**+4** en `core/backend/bunClient.test.ts` (cabeceras `x-destino-*` con y sin destino, 409 con `{ error, codigo }` fijando `codigoBackend`, y fallback 4xx sin cuerpo JSON; 22 → 26 tests),
**+6** en `core/cola/procesadorCola.test.ts` (adjunto con destino con cabeceras y `fileName` de destino, resultado "descartado" persistiendo `resultadoDestino`, rechazo temprano por ítem sin destino en portal con `destinoPorIndice`, `INDICE_ILEGIBLE` pausando sin alarma, `DESTINO_OCUPADO` salteando el ítem, y no regresión en Anatomy sin cabeceras de destino; 42 → 48 tests),
**+1** en `popup/features/queue.test.js` (propagación de `destino` al ítem encolado y `undefined` sin destino, RN-20; 22 → 23 tests),
y **+1** en `sitio/google-classroom/descargarAdjunto.test.js` (fecha del frontmatter en día local a las 23:30 sin saltar a UTC, D-5; 4 → 5 tests).

**De dónde sale el 931** (2026-10-01, plan `02 - 2b-2 Backend escritura a destino y decisión al guardar`). Son los 910 de abajo más **+21** tests repartidos en **+3** archivos nuevos:
**+5** en `backend/accumulator.test.js` (preservarDestino NFR-4, gancho alFinalizar con stream cerrado, manejo de fallos y borrado seguro de .part sin tocar archivo final),
**+11** en `backend/destino/escritura.test.js` (validación de destino con saneo de nombres, comprobación de materia en disco D-3 y decisiones de finalización AC-1, AC-2, AC-3, AC-6, AC-12, AC-13, rechazo por DESTINO_OCUPADO D-7 y filtro de hashes por tamaño D-8),
y **+5** en `backend/handlersBypass.test.js` (comportamiento tradicional para ramonnet, 400 DESTINO_REQUERIDO en Classroom D-9, guardado en ruta con mayúsculas y espacios, 409 INDICE_ILEGIBLE sin tocar disco y cancelación en modo destino E-5).

**De dónde sale el 910** (2026-09-30, plan `01 - 2b-1 Backend raíz por portal y servicio del índice`). Son los 862 de abajo más **+48** tests repartidos en **+7** archivos nuevos:
**+7** en `backend/destino/rutas.test.js` (validación pura de rutas bajo la raíz, traversal, hermanos y disco pelado D:\ en Windows),
**+13** en `core/destino/decidir.test.ts` (tabla de decisión decidirAntes filas 0, 0b, 1, 2, 3, 4 y decidirDespues filas 0, 5, 6 y rechazo, más orden estricto RN-29a/RN-30),
**+2** en `backend/destino/md5.test.js` (cálculo MD5 por stream y cache en memoria por ruta|tamaño|mtime D-4),
**+5** en `backend/destino/recorrido.test.js` (búsqueda por MD5 ignorando Wiki, Mis notas, Clases, carpetas ocultas y symlinks; detección de archivo movido a otra materia AC-5b),
**+6** en `backend/destino/indiceServicio.test.js` (lectura sin crear archivo, JSON inválido byte-idéntico, modificación atómica con candado por raíz y reflejo de cambios a mano RN-26),
**+8** en `core/destino/propuesta.test.ts` (propuesta de carpeta y nombres, omitidos D-7, temas nuevos AC-9, Novedades sin marca y resolución de choques RN-16/RN-16a),
y **+7** en `backend/destino/estado.test.js` (cálculo de estado contra índice y disco, AC-5, AC-5b, AC-7, AC-10, fila 0 .md editado y fila 1 sin hashear).

**De dónde sale el 862** (2026-09-28, plan `classroom-destino-2a-boveda`). Son los 859 de abajo más **+3** tests en `core/destino/carpetas.test.ts` (dos en temas reales para "Notas de evaluaciones" y "Resultados", y uno en publicaciones para mayoría de notas; 20 → 23 tests; el de DESTINOS se renombra sin sumar).

**De dónde sale el 859** (2026-09-27, plan `classroom-destino-2a-anuncio`). Son los 843 de abajo más **+16** tests:
**+10** en `core/destino/nombres.test.ts` (primeraFrase RN-16a; 10 → 20 tests),
**+5** en `core/destino/choques.test.ts` (tests C1–C5 de renombrarChoquesNovedades RN-16a; 4 → 9 tests),
y **+1** en `sitio/google-classroom/scraper.test.js` (test 5c: los enlaces de Novedades conservan el texto del anuncio RN-16a; 40 → 41 tests).

**De dónde sale el 843** (2026-09-27, plan `classroom-destino-2a-publicacion`). Son los 837 de abajo más **+6** tests:
**+5** en `core/destino/carpetas.test.ts` (tests T1–T5 de sugerencia por títulos de publicación RN-7a; 15 → 20 tests),
y **+1** en `sitio/google-classroom/scraper.test.js` (test 5b: los enlaces conservan el título de publicación RN-7a; 39 → 40 tests).

**De dónde sale el 837** (2026-09-27, plan `classroom-destino-2a-adopcion`). Son los 801 de abajo más **+36** tests (y 4 archivos nuevos en `core/destino/`):
**+7** en `core/destino/indice.test.ts` (ida y vuelta, serialización ordenada, errores de parseo y claves compuestas),
**+15** en `core/destino/carpetas.test.ts` (7 destinos, sugerencias por regex con anclaje y resolución con docente),
**+10** en `core/destino/nombres.test.ts` (4 ejemplos AC-11, docente, videos/accesos md, copias y prefijo de módulo),
y **+4** en `core/destino/choques.test.ts` (detección de colisiones de ruta y nombre con md5 disjunto, y descarte de duplicados PA-2).

**De dónde sale el 801** (2026-09-27, plan `classroom-novedades-scroll`). Son los 799 de abajo más **+2** tests en `sitio/google-classroom/scraper.test.js` (tests 39 y 40: scrolleo del documento ignorando <nav> lateral sin scroll real para paginar Novedades, y preferencia de contenedor con scroll real sobre el documento; 37 → 39 tests).

**De dónde sale el 799** (2026-09-27, plan `classroom-fin-descarga-todos`). Son los 798 de abajo más **+1** test en `core/estado/appState.test.ts` (`AppState.limpiarColaConservandoLista`: vacía la cola pero conserva la lista, el origen y el recorrido; 37 → 38 tests).

**De dónde sale el 798** (2026-09-27, plan `classroom-vista-del-curso`). Son los 796 de abajo más **+2** tests en `sitio/google-classroom/scraper.test.js` (tests 37 y 38: descarte de vista transitoria de otro curso en Trabajo y descarte de caída a body en Novedades con ningún c-wiz visible; 35 → 37 tests).

**De dónde sale el 796** (2026-09-27, plan `loader-con-progreso`). Son los 764 de abajo más **+32** tests (y 2 archivos nuevos):
**+7** en `core/estado/recorridoTodos.test.ts` (duracionMs, actual, limpieza de actual en latido/curso, progreso en reductor; 16 → 23 tests),
**+13** en el archivo nuevo `core/estado/progresoEscaneo.test.ts` (funciones puras de reloj, textos de fase, estimación restante y vistas del loader),
**+7** en `sitio/google-classroom/scraper.test.js` (tests 29–34 y 36: serialización de avisos, reporte de progreso, un curso con idEscaneo, frecuencia ≥ 500 ms, vuelta a portada /h, duracionMs en cursos e inicio con lanzadoEn; 28 → 35 tests),
y **+5** en el archivo nuevo `popup/features/loaderDetalle.preact.test.js` (isla del detalle del loader: líneas/pie, lista de cursos con marcas y resalte de actual, reloj fake timers, y limpiar).

**De dónde sale el 764** (2026-09-27, correcciones de `classroom-escanear-todas`). Son los 758 de abajo más **+6** tests:
**+4** en `sitio/google-classroom/scraper.test.js` (tests 25–28: asentado de vacío con 11 li, marcador con progressbar, demora en montar nav, y demora en vista de archivadas; 24 → 28 tests),
y **+2** en `core/estado/recorridoTodos.test.ts` (estado terminal en reductor: ignorar eventos tras fin cortado, y materializado tras fin; 14 → 16 tests).

**De dónde sale el 758** (2026-09-25, `classroom-escanear-todas`). Son los 724 de abajo más **+34** tests:
**+6** en `sitio/google-classroom/scraper.test.js` (tests 19–24: modo todos, eventos, visibilidad, curso fallido, curso vacío, tope curso),
**+14** en el archivo nuevo `core/estado/recorridoTodos.test.ts` (reductor puro, vigencia, resumen, enlacesDe),
**+5** en `background.test.js` (manejador IPC `recorrido_evento` persistiendo en `storage.local.recorridoTodos`),
**+6** en `core/estado/origenListado.test.ts` (decisión al abrir con recorrido y portada, 9 → 15 tests),
y **+3** en `popup/features/listaClases.preact.test.js` (`ctx.grupos` de cursos, 36 → 39 tests).

**De dónde sale el 724** (2026-09-22, identidad en cursos archivados de Classroom corte 1). Son los 723 de abajo más
**+1** test en `sitio/google-classroom/scraper.test.js` (test 18: un ancla del curso fuera del `<h1>` no confirma el title; el test 15 no suma, cambia para probar el mecanismo real sin el ancla inventada).

**De dónde sale el 723** (2026-09-21, validar identidad del curso en Classroom corte 1). Son los 719 de abajo más
**+4** tests en `sitio/google-classroom/scraper.test.js`: test 14 (title desfasado no manda sobre el sidebar),
test 15 (curso archivado valida title contra anclas del DOM), test 16 (title genérico sin sidebar no lista y avisa),
y test 17 (ítem de otro curso aborta escaneo para no mezclar archivos).

**De dónde sale el 719** (2026-09-21, no listar adjuntos a medio hidratar en Classroom corte 1). Son los 716 de abajo más
**+2** tests en `sitio/google-classroom/scraper.test.js` (test 12: espera de hidratación; test 13: descarte y conteo de adjunto no resuelto)
y **+1** en `popup/features/listaClases.preact.test.js` (`ctx.nota` en modo lista).

**De dónde sale el 716** (2026-09-13, abrir todos los ítems de Classroom corte 1). Son los 715 de abajo más
**+1** test en `sitio/google-classroom/scraper.test.js` (test 11: apertura de todos los ítems plegados en el mismo tick).

**De dónde sale el 715** (2026-09-13, lista guardada y Explorar en Linux para Classroom corte 1). Son los 706 de abajo más
**+7** en `core/estado/origenListado.test.ts` (archivo nuevo, 42 → 43 archivos), **+1** en `core/estado/appState.test.ts`
y **+1** en `sitio/registro.test.ts`.

**De dónde sale el 706** (2026-09-12, verificación B de Classroom corte 1). Son los 702 de abajo más
**+4** tests en `sitio/inyeccion.test.js` (archivo nuevo, 41 → 42 archivos), que fijan que
`escanearListado` compila como expresión antes de inyectarse por `executeScript`.

**De dónde sale el 702** (2026-09-12, corte 1 de Google Classroom). Son los 674 de abajo más
**+28** tests nuevos repartidos en 3 archivos nuevos (38 → 41 archivos) y 3 archivos existentes:

- **+16** en `sitio/google-classroom/` (3 archivos nuevos):
  - `descargarAdjunto.test.js` (**+4**): URL de Drive con `authuser`, rechazo sin `authuser`,
    data URI markdown de acceso con tildes, id vacío.
  - `parserTitulos.test.js` (**+2**): `clasificarCarpeta` con curso saneado, cursos distintos con
    mismo tema dan carpetas distintas.
  - `scraper.test.js` (**+10**): Trabajo en clase y Novedades, ignorar vista oculta, tema
    paginado entero (11), ítem plegado, accesos `.md` para Drive video/YouTube/vínculo, desempate
    de nombres con material, `authuser` de `/u/N/`, curso vacío sin esperar tope de pintado, corte
    por visibilidad de pestaña, deduplicación entre vistas.
- **+4** en `core/cola/procesadorCola.test.ts`: política de cookies de adjuntos (`omit` vs
  `include`) y rechazo tipado de respuesta HTML cuando el título no es `.html`/`.htm`.
- **+5** en `core/util/texto.test.ts`: `nombreEnDisco` (conservar dobles espacios, caracteres
  válidos en disco, basename con slash/backslash, fallback vacío, y test de paridad con
  `backend/utils.js`).
- **+3** en `sitio/registro.test.ts`: reclamación de URLs de Classroom, no reclamar `/h`, y
  `topeEscaneoMs >= 120000` mayor que el de Anatomy.

**De dónde salía el 674** (2026-08-13). Son los 673 de abajo más **+1** en
`popup/features/pisoVisible.test.js` (`hayPendiente`), que fija el modo de falla que el piso
estrena: **el código que LEE el DOM justo después de pedir una escritura**. Antes la escritura
era sincrónica y medir a continuación medía el estado nuevo; con el piso puede estar en cola, y
la medición lee el viejo. Costó la línea divisoria del footer —`sincronizarFooterVacio()` le
ponía `.vacia`, que lo esconde entero— y es el primer sitio donde buscar si aparece otro.

**De dónde salía el 673** (2026-08-13). Son los 668 de abajo más **+5** en
`popup/features/filters.test.js`: el eje de **materia en Disponibles**, que no existía en un
portal de dos niveles. Tres fijan el armado de la sección —que aparezca con dos módulos o más,
que **no** aparezca con uno solo (una opción no filtra nada) y que **no** aparezca en un portal
de un nivel, donde la carpeta la pone el input— y dos, el filtrado: que una clase con módulo
responda al Set, y que con el Set vacío el input en blanco no la esconda. Ese último es el que
protege contra el arreglo ingenuo: antes de esto `coincideMateria` era `true` fijo para toda
clase con módulo, precisamente para que el input vacío no borrara la lista entera.

**De dónde salía el 668** (2026-08-13). Son los 658 de abajo más **+10** en
**`popup/features/pisoVisible.test.js`, archivo nuevo** (de ahí 37 → 38 archivos): el mínimo de
tiempo que un cartel de "estoy trabajando" tiene que quedarse en pantalla. Lo que fijan, y por qué
esos casos: los dos tiempos medidos entran como constantes de los tests (**117 ms** el botón,
**248 ms** el loader), así que si alguien afloja el piso, el test que se rompe **nombra el defecto
real** en vez de un número redondo. Los otros dos que valen son el que fija que un rótulo de
estado **no** lleva piso —el contador del botón, que con piso se vuelve pegajoso al tildar
casillas— y el de coalescencia: de tres cambios durante el piso sale **uno**, porque pintar los
tres en fila es un parpadeo peor que el que esto viene a sacar. El reloj y el temporizador se
inyectan: lo que se prueba es una decisión de tiempo, no cuántos ticks pasaron.

**De dónde salía el 658** (2026-08-13). Son los **610** de la tanda de loaders más los **+48** del
bloqueador reutilizable, los controles que siguen al resultado, los carteles de lista vacía y la
capa flotante compartida:

- **+10** en **`popup/features/bloqueo.test.js`, archivo nuevo** (de ahí 35 → 36 archivos). Fija
  el contrato del §2 de `~/Boveda/Proyectos/courseDownloader/Diseños/alertas-y-bloqueo-diseno.md`, que hasta ahora vivía copiado en tres
  funciones de `popup.js` — o sea, **en el único archivo que la suite no puede ver**. Lo que más
  vale de los diez es el que fija la asimetría: liberar NO escribe `disabled = false`. Esa regla
  estaba sólo en prosa y es la que, violada, enciende el buscador sin lista.
- **+6** en `popup/features/filters.test.js` — que "Todos" se apague cuando el filtro no dejó
  nada seleccionable, que alcance UNA pendiente visible para encenderlo, que las pendientes
  escondidas por el filtro no cuenten, que el `title` distinga las dos causas, y los dos de la
  Cola (la que se está bajando no cuenta). El test viejo de `desbanearFiltros` **falló al hacer
  el cambio**, que es lo que se esperaba: ahora hay dos condiciones y no una.
- **+4** más en el mismo archivo, por "Ordenar"/"Seleccionar". El que vale es el que fija que
  los **dos predicados no coinciden**: con clases visibles pero ninguna marcable, "Todos" se
  apaga y **ordenar sigue encendido**. Compartirlos apagaría un control que sirve, y es el
  error que un `haySeleccionablesVisibles()` reutilizado por comodidad habría metido. Otro fija
  que el buscador y los filtros **no se apagan ni con cero visibles**: son la salida.
- **+3** en `plataforma/composicion.test.ts`, por `sitios.todos()` — el que alimenta la card de
  "no estás en un portal reconocido", que **nombra** los portales en vez de decir "abrí un
  portal". Su comentario guarda la trampa que costó un rojo: comparar **descriptores** en una
  aserción los inspecciona, eso invoca el getter `escanearListado`, y muere con `Scraper is not
  defined` — un fallo que no habla de lo que se prueba. Se compara por `id`.
- **+13** en **`popup/features/capa.preact.test.js`, archivo nuevo** (de ahí 36 → 37 archivos).
  Fija el contrato de la capa flotante compartida, y **cada caso es una ausencia real**: los
  cuatro flotantes del popup (advertencia, faceta, onboarding, campanita) se escribieron cuatro
  veces y ninguno cerraba con Escape ni con clic afuera. El que más vale es el del
  `contenedorRef`: sin él, el clic en el disparador cuenta como "afuera", se cierra por ahí y el
  `onClick` del botón lo reabre — el panel no se cierra nunca y parece que el botón está roto.
  **+5 más** al migrar los otros tres consumidores, sobre `abrirCapa` (el puente imperativo que
  usan `popup.js` y `faceta.js`): que saque su root del `<body>` al cerrar y no deje nodos
  colgando, que `alCerrar` corra **una sola vez** —hay guarda de reentrada, porque "Entendido"
  cierra y su efecto puede volver a llamar—, y que las interpolaciones se escapen. Este último
  no es ceremonia: el modal de advertencia venía de un `card.innerHTML` con `${titulo}` adentro.
  **+7 más** por el foco atrapado: que el foco entre al abrir, que el Tab cicle en los dos
  extremos, que vuelva si se escapó, que se restituya a quien lo tenía al cerrar, que **ignore
  lo que esté dentro de un `[inert]`** (las slides ocultas del tour) y que la variante anclada
  **no** atrape — no tapa nada, así que salir con Tab es legítimo.

**Y de dónde salía el 610** (2026-08-12, medido en `integracion-alertas`). Primero el subtotal de
las cinco ramas mergeadas, que da **591**, y después los **+19** de la tanda de loaders:

- **+5** en `sitio/registro.test.ts` — el tope del escaneo por portal (`topeEscaneoMs`). Apuntan
  al **valor**, no a que el campo exista: eso ya lo obliga `tsc`, y el defecto fue un tope que
  existía y estaba mal (6 s contra ~11 s de escaneo real). Fijan un piso, el margen de Anatomy
  sobre su medición, y que el orden entre los dos portales no se invierta por un copy-paste
  entre configs — que es literalmente cómo se escribe un portal nuevo acá.
- **+6** en `core/backend/bunClient.test.ts` — los dos `fetch` que no tenían techo. Uno de ellos
  fija la desproporción entre los dos timeouts **contra el otro valor** y no contra una
  constante, para que un "unifiquemos los timeouts" lo rompa en vez de pasar.
- **+8** en **`plataforma/composicion.test.ts`, archivo nuevo** (de ahí 34 → 35 archivos). Es el
  que más vale de los tres: el wrapper `sitios` es el export que comparten el SW y el popup
  **precisamente para que la regla de resolución no pueda divergir**, y no tenía ni un test
  propio. Lo cubierto era `sitio/registro.ts`, la capa de abajo, que **no** implementa la
  migración del `sitioId` ausente. Ahora están los tres casos: ausente → legado;
  presente-pero-no-registrado → huérfano; por URL → sin migración.

Y el subtotal de las cinco ramas: son los 578 de `main` más
**+9** del frente de la alerta de conexión — 4 en `serverConnection.test.js` (que no duplique el
diagnóstico en el footer ni en el botón; que la toolbar se **bloquee y no se esconda**, con las
pestañas quedando operativas; que el bloqueo se levante al reconectar) y **5 en
`listaClases.preact.test.js`**, que son los que importan: fijan que la alerta y las listas
**comparten contenedor** —así que no puede volver a verse la lista debajo del banner— y que el
wrapper suelte su marco cuando la región la llena una card. **+2** más de la selección que sigue
al filtro (`filters.test.js`).

Y **+2** de las dos ramas del copy genérico (`onboarding.preact.test.js`): 578 + 9 + 2 + 2 = **591**,
medido, no sumado.

**La cuenta ya se equivocó una vez y conviene dejarlo escrito, porque es para lo que existe esta
sección**: la rama del frente de alertas anotó que «mergeado todo el baseline es 589» sumando de
memoria, y le faltaban justamente esos **+2** del copy. 589 era el subtotal de las ramas 3, 4 y 5.
El merge además dejó **tres conflictos de cabecera de versión** (`popup.js`,
`serverConnection.js`) y **uno en esta misma tabla**, los cuatro de contexto y ninguno de lógica:
las dos ramas se habían escrito cada una asumiendo que se mergeaba primero. Al mergear se re-mide
con `pnpm test`; la aritmética a mano ya falló acá y en el conteo de la deuda.

**El alcance del lint creció el 2026-08-12** sin que los números cambien: la fusión del backend
(ADR-0015) metió `backend/` en el repo, y `pnpm run lint` corre `eslint .`, así que **el servidor Bun
entró bajo la misma red que la extensión** — tiene su bloque en `eslint.config.js` con globals de
Node + `Bun`, y no se le aflojó ninguna regla. Al entrar destapó 16 errores (`process`/`Bun` sin
declarar) y 7 warnings, todos de higiene y todos limpiados en el mismo corte con el criterio de
abajo. La suite y `tsc` **no** lo alcanzan: el backend no tiene tests y no está en el `include`.

Desde el 2026-08-03 el lint está **limpio del todo**: un error *y también* un warning nuevo son
una regresión. Los 6 warnings que había (4 `catch (e)` con el binding sin usar, 2 argumentos sin
usar) se limpiaron con `catch {}` y prefijo `_`, sin tocar comportamiento.

**Ojo con el alcance de `tsc`, que no es automático**: `allowJs` está en `false` y los dos
entrypoints son `.js`, así que `tsc` los saltea junto con todo su grafo de imports. Lo que
realmente typechequea es el `include` de `tsconfig.json` — hoy `core/`, `plataforma/` y
`sitio/`: **47 archivos** (35 + 8 + 4, tests `.ts` incluidos, medidos con `--listFiles` el
2026-08-07, después del corte 7). *(Y van dos veces que el número se quedó corto solo: decía
39 desde el 2026-08-04 —el corte 2 del multi-sitio sumó `sitio/registro.ts` y su test sin que
nadie re-midiera— y decía 42 desde el 2026-08-05, cuando el segundo tramo del multiportal sumó
`core/cola/identidadClase.ts` y su test. Es el recordatorio de que este número no se
mantiene solo.)* **Ojo con lo que el corte 7 NO sumó**: los tres hermanos `.js` del adaptador
nuevo (`scraper`, `parserTitulos`, `resolverManifiesto`) **no** los ve `tsc`, igual que los de
Ramón Net — `allowJs` está en `false`. De la carpeta del portal nuevo sólo entra `config.ts`.
**`shared/` salió del `include` en la Fase 6a: la carpeta dejó de existir.** `entrypoints/`
figura en la lista pero **aporta cero archivos** — los dos son `.js`, y ahí está la trampa, no
la salida. Una carpeta con `.ts` que no esté listada pasa la compuerta en
verde sin que nadie la mire; fue el caso de `shared/` y `plataforma/` entre la Fase 5b y el
2026-08-03 (ver `~/Boveda/Proyectos/courseDownloader/Deuda.md` §Testing). Al migrar `.ts` a una raíz nueva,
agregala al `include` y confirmá con `pnpm exec tsc --noEmit --listFiles`.

## Cómo correr los tests

```
pnpm install      # una sola vez (instala las devDependencies en node_modules/, gitignorado)
pnpm test         # corre todo una vez (vitest run)
pnpm run test:watch  # modo watch durante desarrollo
```

La extensión **sí** se empaqueta desde la Fase 3 de la re-arquitectura (WXT + Vite → `.output/chrome-mv3/`) y el núcleo se está migrando a TypeScript: ADR-0008 reemplazó a `docs/adr/0001-no-bundler-or-typescript-yet.md`. Lo que sigue siendo cierto es que la extensión no tiene dependencias de **runtime** — todo `package.json` es tooling (Vitest, ESLint, `tsc`, WXT).

## Stack elegido

**Vitest + jsdom.** Ver justificación en `docs/tech-stack.md`. No usar Jest — Vitest no requiere configuración de Babel/TS aparte y arranca más rápido, y no hay ninguna razón específica del proyecto para preferir Jest.

Nota histórica sobre el import: `shared/utils.js` no era un módulo ESM/CJS y hubo que agregarle un guard de exportación para poder testearlo. Ya no aplica —ese archivo se repartió en la Fase 6a y todo el núcleo es ESM/TypeScript—, pero explica por qué `package.json` **no** declara `"type": "module"`.

## Qué testear primero, y por qué

### 1. Lógica pura (lo que hoy es `core/util/`) — prioridad máxima ✅ cubierto (inicial)

Fue lo primero porque era la única capa de negocio ya desacoplada del DOM y de `chrome.*`: se testea sin ningún mock. Vivía en `shared/utils.js` (cubierto en `shared/utils.test.js`, más `escaparHtml`, agregado con el fix de XSS); desde la Fase 6a son `core/util/texto.test.ts` y `core/util/reintentos.test.ts`. El *mecanismo* de parsing/clasificación vive en `docs/patterns.md` §Sanitización; acá sólo el *por qué* de la prioridad de test. En orden de criticidad:

1. **`formatTitleStructured`** — la función más compleja del proyecto (múltiples regex aplicados en secuencia, donde el orden importa). Un bug acá corrompe el nombre de archivo de la clase descargada.
2. **`clasificarCatedraYCarpeta`** — determina a qué carpeta/cátedra se asigna cada clase. Un bug acá mueve archivos al lugar equivocado silenciosamente.
3. **`parseSmartDate`** — heurística de desambiguación día/mes (la regla exacta, en `docs/patterns.md` §Sanitización). Fácil de romper con un cambio aparentemente inocuo.
4. **`sanitizarTexto`** — nombres de archivo inválidos rompen la escritura a disco del backend Bun.

Casos de borde a cubrir explícitamente para `formatTitleStructured`/`clasificarCatedraYCarpeta`: títulos sin fecha, títulos con cátedra explícita ("CATEDRA B") vs. implícita ("ANATO B"), títulos con acentos, títulos con múltiples números que podrían confundirse con clase/parte/fecha.

### 2. Funciones de soporte de esa misma capa (prioridad media)

- `calcularMétricasProgreso` / `formatearMB` / `calcularProyeccionMB` — cálculos de telemetría, bajo riesgo pero baratos de testear.
- `fetchConReintentos` — requiere mockear `fetch` global (`vi.stubGlobal` o similar) y un `AbortController` real para el caso de cancelación.

### 3. Service worker: `background.js`, `core/cola/` y `core/hls/` — cubierto

- **el motor HLS** (`core/hls/hlsEngine.test.ts`): cubierta la función pura `descargarYAnalizarIndexM3u8` (parseo del manifiesto + `#EXT-X-KEY` + absolutización de fragmentos). También el **pool de 6 workers** `compilarTranscodificacionStream`. **Desde la Fase 6 no se stubea ni un global**: el motor es una factory y el test le pasa sus cuatro colaboradores, más el `contexto` de la ráfaga y el callback `abortarHermanos` que antes eran `SessionState` y `controladorGraficoActivo` leídos del ambiente. Se verifica el reparto de índices sin duplicar/saltear con tope de concurrencia 6, turbo vs blob, descifrado AES por fragmento, el abort en cascada ante un fallo real (los hermanos rechazan `AbortError` callado y gana el error real), el `signal` ya abortado y el throttling del progreso — más el path del reintento 4xx (bug 400: 3 intentos → propaga el error tipado; un no-rechazo no se reintenta).
- **`background.js`** (`background.test.js`): cubiertos los handlers IPC del dict `manejadoresIPC` (encolar/remover/estados en progreso) **y, desde 2026-08-03, el bucle de descarga completo + el auto-heal**, con un **harness manual** (`crearArea` + un `chrome` mock con store en memoria) que importa el SW sin modificar código de producción: `importScripts` se neutraliza, `chrome.*` se mockea (incluido `chrome.notifications`, cuyo `onClicked` se registra al cargar el SW), y el listener de `onMessage` se captura al registrarse. **No** se usa `sinon-chrome` (añade dep de runtime, contra ADR-0001). El bucle (`procesarSiguienteElementoDeLaCola`) se ejercita arrancándolo por su camino real (IPC `iniciar_descarga_cola`) con el motor HLS stubeado, y se espera a que drene. Dos aprendizajes del harness, que valen para quien lo extienda: (1) `loopActivo` es estado de MÓDULO, así que un test que deje el bucle marcado como activo rompe al siguiente — hay un `afterEach` que lo resetea por el único camino público que lo apaga (`abortar_rafaga_inmediata`); (2) los flags de sesión hay que moverlos por IPC y no escribiéndolos a mano en el store, porque `iniciar_descarga_cola` resetea `frenadoSuaveSolicitado` y `abortar_rafaga_inmediata` es quien apaga `loopActivo` — sembrarlos directo da un test que pasa sin probar el camino real. Sigue afuera el listener `chrome.notifications.onClicked` (no alcanzable desde el harness IPC). **Desde la Fase 6b el harness construye el procesador de cola REAL** (`crearProcesadorCola` con dobles de sus once colaboradores): ya no stubea el bucle, lo ejercita. Y **desde el 2026-08-03 casi no mockea `chrome.*`**: el auto-heal va por `ProgramadorEnMemoria` y el IPC entero por `MensajeriaEnMemoria`. `chrome.storage`, `chrome.alarms`, `chrome.runtime.onMessage` y `chrome.runtime.sendMessage` son getters que **tiran** si el SW los toca, para que una regresión no pase en silencio. Dos consecuencias para quien escriba tests acá: los mensajes que emite el SW se leen en `mensajeria.notificados` —que a propósito no incluye los que mandó el propio test para invocarlo, cosa que el array único del mock viejo no distinguía—, y el harness construye el doble con timeout de 5s porque los handlers responden tras varios `await`: con el 0ms por defecto el puerto rechazaría antes de la respuesta y los tests fallarían por el reloj. Eso trajo un cambio de fidelidad que conviene conocer antes de escribir un test de alarma: el doble sólo notifica si la alarma está **programada** (como el navegador), así que sembrar "la cola quedó pausada" ahora incluye programarla; y los disparos se hacen con `dispararYEsperar()`, que aguarda al handler `async` en vez de dormir un rato y cruzar los dedos. La lógica de storage del historial en sí **sí** está cubierta, aislada, en `core/historial/historialFallos.test.ts` (con el adaptador en memoria del puerto, sin mocks de `chrome.*`).

### 4. `popup.js` — parcial: lo ya extraído está cubierto, el núcleo sigue bloqueado

El `popup.js` original era un único closure `DOMContentLoaded` con ~50 funciones anidadas no exportables — no testeable así. La Fase 2 (cerrada) extrajo la lógica cohesiva a `popup/features/*` (y a islas Preact), y esos módulos **sí** se testean de forma aislada: hay tests para `serverConnection`, `queue`, `filters`, `faceta` (el módulo que hasta el cierre de la Fase 2 se llamó `catedra`) y las seis islas Preact. Lo que queda sin cubrir es el núcleo de `popup.js` que por diseño permanece en el closure (init + wiring + orquestación de scraping/render, que ADR-0005 define como estado final) — ver `~/Boveda/Proyectos/courseDownloader/Diseños/ROADMAP.md` Fase 2 y `docs/adr/0005-feature-driven-popup-split.md`.

## Qué NO testear (por ahora)

- El render de la lista de clases se migró a la isla Preact `popup/features/listaClases.preact.js`, que **sí** está cubierta con jsdom (`listaClases.preact.test.js`). Lo que queda de `renderers.js` (`pintarTelemetria`, más los ports `construirFilaClaseDOM`/`renderizarTarjetaEstado` que quedaron como referencia muerta hasta la Etapa 2 de la migración) y `sitio/ramonnet/scraper.js` (scraping de un DOM de terceros) siguen de menor prioridad que la lógica de negocio pura. Si se testean, usar jsdom para simular el DOM. **Ojo con qué significa ese hueco en el caso del scraper**: `escanearAulaVirtual` se inyecta en la pestaña del portal y tiene que ser autocontenida (ver `docs/architecture.md` §Capa 2), así que romperle esa regla —subiendo una constante suya al `config.ts`, por ejemplo— no lo detecta ninguna de las cuatro verificaciones. Es el único punto donde "no hay test" implica que sólo lo agarra abrir el popup contra el aula virtual.
- No hay necesidad de tests end-to-end automatizados (ej. Playwright) contra el backend Bun real — el golden path manual descrito en `docs/contributing.md` cumple ese rol mientras el proyecto sea de este tamaño.

## Convención de archivos de test

Co-locar el test junto al archivo que testea: `core/util/texto.test.ts` al lado de `core/util/texto.ts` (no una carpeta `__tests__/` separada) — sigue el patrón `*.test.ts` mencionado como referencia en proyectos hermanos, adaptado a `.js`.
