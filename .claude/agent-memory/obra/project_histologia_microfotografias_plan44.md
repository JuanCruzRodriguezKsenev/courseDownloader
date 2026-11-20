---
name: project-histologia-microfotografias-plan44
description: Histología plan 44 — destinoSugerido (portal propone la ruta), panelAMarkdown, nombres literales con sufijo global y olvidar-curso; dónde el plan acertó y los tropiezos menores
metadata:
  type: project
---

Rama `histologia-microfotografias` (`78c75b4`..`6ab6a26`, desde `main` `a621cec`). Compuerta 98 archivos / 1499 tests. Hecho hasta el §8; faltan Chrome y §9 [USUARIO].

- `EnlaceListado.destinoSugerido` viaja por popup.js, destino.js (2), vistas.ts (2); el tipo del visto sale de `ItemVisto extends ItemEntradaPropuesta`. Precedencia en `propuesta.ts`: carpetas[clave] > sugerido > temas; nombre: archivos > nombres > sugerido > proponerNombre.
- `completarEscaneo` siempre aplica sufijo global + carpetas `NN`; el h1 de `slideview` entra al mismo pool de 6.
- `olvidar-curso.js` clasifica por md5; ensayo sobre copia del índice real da 91 «sólo índice».

**Dónde el plan se quedó corto (poco):**
- El grep de verificación `replace(/\[^` no matchea (el código no escapa `[`); usar `grep -F`.
- Dos tests de `completarEscaneo.test.js` asumían RN-10 por sección y que un `slideview` no se pide: había que reescribirlos (el plan sólo decía «ajustá» en fichaMd). El plan 44 acertó con inyeccion/registro: pasaron sin cambios.
- Al ordenar claves de un índice en un test, ojo con el orden alfabético (`google-classroom` < `sites-…`).

**Why:** el plan se escribió con radio de impacto completo tras el 43.
**How to apply:** en planes que cambian una regla de sufijo/orden de un portal, buscar en `completarEscaneo.test.js` los tests de esa regla antes de empezar.
