---
name: project-histologia-ficha-por-seccion-plan43
description: Histología plan 43 — una ficha .md por sección, id seccion:…, sufijo RN-10 en completarEscaneo; dónde el plan se quedó corto
metadata:
  type: project
---

Rama `histologia-ficha-por-seccion` (`929ebca` código, `19bdca5` docs, desde `main` `303bd9b`): 75 `.png` + 16 `.md`. Compuerta 97 archivos / 1470 tests.

- Id de la ficha: `seccion:<sección>:<n1>:<título1>…` (títulos finales en el id; enlace, tejido, tinción y descripción se releen al bajar). `armarIdSeccion`/`leerIdSeccion`/`titulosConSufijo`/`armarSeccionMd` en `fichaMd.js`; el scraper inyectado arma el id inline.
- `completarEscaneo` ahora SIEMPRE aplica el sufijo y reescribe el id (sin salida temprana por falta de galerías).

**Dónde el plan se quedó corto:**
- Omitió `sitio/inyeccion.test.js` (espera 20 ítems del escaneo de Histología → 13). Misma clase de omisión que el plan 32: un test de inyección en JSDOM que cuenta ítems de un portal no figura en el radio de impacto. Buscar siempre `grep -rn <portal> sitio/*.test.js`.
- Trampa propia: `{ titulo, enlace, ...datos }` con `datos` de `extraerDatosSlideview` pisaba el título del id con el `<h1>` del visor; poner `...datos` primero.
- La rama git ya existía pero sin worktree: `git worktree add .worktrees/<rama> <rama>`.
- El grep de «no queda rastro» del plan matchea los CHANGELOG de cabecera (mencionan `ficha:`, `armarFichaMd`); no es rastro de código.

**Why:** el plan se escribió como diff del 41 y no listó los tests de inyección.
**How to apply:** en cambios de contrato de ítems de un portal, revisar `sitio/inyeccion.test.js` y `sitio/registro.test.ts`.
