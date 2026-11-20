---
name: project-histologia-unlp-plan41
description: Plan 41 (portal Histología UNLP, imagen + ficha por corte) escrito 2026-11-19; decisiones de Juan, mediciones y qué falta
metadata:
  type: project
---

Plan 41 + spec `Specs/histologia-unlp/` (aprobada) escritos el 2026-11-19; rama `histologia-unlp` creada desde `main` (sin commits). Va a `obra`.

- Origen: informe de `researcher` (bandeja, estado pendiente) sobre el Google Sites de la cátedra de Histología de Medicina UNLP. Juan pidió bajar las **imágenes con título** para su bóveda y flashcards.
- Hallazgo clave: los 75 enlaces son visores Zoomify (`.zif` de hasta 509 MB, TIFF piramidal con mosaicos JPEG, se lee por rango). Juan decidió **no bajar el `.zif`**: se baja la miniatura 1280 px que ya está en la página de la cátedra y la alta queda como enlace.
- Las URLs de esas imágenes (`sites.google.com/sitesv-images-rt/…`) **vencen**: 403 con la página vieja o sin cookies de invitado; 200 con la página recién leída. Por eso el resolutor las relee al bajar.
- 42 enlaces `slideview`, 24 `galleryview` (el corte sale del arreglo `annotations` y `page`), 6 `gallery` (sin medir), 3 externos (UdelaR ×2, histomap).
- Destino: Juan eligió asociar una vez en el editor `karla/Histologia` (destino por índice, como Mate C); no toca el backend salvo las dos listas de `backend/destino/portales.js`.
- Escaneo en dos etapas: la pestaña no puede leer histologyguide.com (sin CORS); el plan propone `completarEscaneo` opcional en el puerto, corrido en el popup.
- Pendiente de `obra` (§1): M-1 desde el SW, M-4b (`page` 1-based) y `gallery`. Pasos [USUARIO] al final.

- **2026-11-19 (2ª ronda):** DOM medido con script en consola: 75 imágenes, 16 secciones (6,6,7,8,5,4,3,2,2,4,6,5,3,5,4,5), títulos de sección = texto suelto, imágenes sin alt. Juan pidió **un .md por sección** (todos los cortes de la sección, marcados o no); spec RN-3/6/8/10 y plan reescritos, commit bóveda a874d91. Nuevos MEDIR: M-6 títulos repetidos en sección, M-7 imagen de 120 px (Sangre).

- **2026-11-19 21:25:** la versión vieja (ficha por corte) ya estaba **mergeada** (22a289e, 15:25) cuando se reescribió el plan; la revisión «un .md por sección» **no la ejecutó nadie**. Hay que convertirla en un plan delta nuevo (43) sobre `main`, rama nueva; no se reusa `histologia-unlp`.

**Why:** el final de Medicina era el 30/11 o el 14/12 y esto no llega; es para después.
**How to apply:** al abrir la ronda siguiente leer el informe de `obra` (`Informes/41 - …`) y sus hallazgos; no volver a medir lo ya medido.

- **2026-11-19 (cierre del 43):** `obra` ejecutó el 43 (rama `histologia-ficha-por-seccion`, `929ebca`/`19bdca5`/`c5979ad`), 1470 tests. Revisé el diff: el sufijo y el id se recalculan en `completarEscaneo` agrupando por `tema`, consistente con la agrupación del scraper. Su hallazgo «el 41 no está mergeado» era falso; corregí `Ramas en revisión.md` (el checklist del 43 absorbe AC-5/6/9 del 41). M-6/M-7 quedaron para Juan en Chrome. Rama y worktree `histologia-unlp` borrables.

- **2026-11-19 (plan 44):** la prueba del 43 en `~/Descargas/karla/Medicina/Histología, Citología y Embriología/` falló: snake_case (lo hace `proponerNombre` del destino por índice para TODOS los portales), `_foto_N` (sufijo RN-16 del destino con el idArchivo, porque los 4 repetidos entre secciones cayeron en `.`), `temas` en `"."` y listas cortadas en el primer `<ul`. Plan 44 + spec revisada (bóveda `f25ad03`), rama/worktree `histologia-microfotografias` desde `a621cec`. Mecanismo: `EnlaceListado.destinoSugerido` (ruta relativa a la materia con nombre) que gana sobre `temas` en `proponerParaCurso`; `<h1>` de las 42 slideview en `completarEscaneo`; sufijo ` 2` GLOBAL (Juan; los 4 pares repetidos son imágenes distintas); comando `backend/adopcion/olvidar-curso.js` y rebajar (no reubicar).
  - Trampas medidas: `archivos[clave].nombre` (fijoEnIndice) fija el nombre viejo; borrar sólo el archivo deja fila 3 con ruta/nombre viejos. `…/<cap>-page-N.html` de histologyguide devuelve la página de ayuda (sin texto). MH 033 Blood Smear es 120×60 en origen (RN-18). `&micro;` no se decodificaba.
  - Decisiones de Juan: título = `<h1>`; miniatura marcada sólo en la verificación; `tipo: acceso` queda hasta que `bibliotecario` lo defina.

- **2026-11-19 (cierre del 44):** obra terminó (`78c75b4`..`6ab6a26`, memoria `1d06afc`); `verificador` confirmó 98/1499, lint 0, tsc, build, ensayo 91 «sólo índice» sobre copia. Revisé el diff: coincide con el plan. Hueco sin efecto hoy: `backend/adopcion/editor.js` no copia `destinoSugerido` → nota en `Deuda/` (baja). Entrada del 44 escrita en `Ramas en revisión.md`. Falta: pasos [USUARIO] §9 (olvidar-curso, rebajar, script de criterios) y merge.
