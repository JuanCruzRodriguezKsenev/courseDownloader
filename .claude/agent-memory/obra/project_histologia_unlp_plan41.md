---
name: project-histologia-unlp-plan41
description: Histología UNLP, noveno portal (plan 41) — escaneo en dos etapas, completarEscaneo en el puerto, idArchivo con título, dónde el plan se quedó corto
metadata:
  type: project
---

Portal `sites-histologia` (rama `histologia-unlp`, commits `beee07d` código y `3ccbf54` docs, sobre `main` `ca684fb`): 75 microfotografías → `<título>.png` + `<título>.md`. Compuerta 97 archivos / 1459 tests.

**Decisiones que el plan no cerraba (y cómo se resolvieron):**
- `completarEscaneo?` entró al puerto (22→23) y vive dentro de `scraper.js` (`ScraperSitesHistologia.completarEscaneo`), no en un global nuevo; `popup.js` lo llama tras el chequeo de `aviso` y antes de `aplicarEnlacesEscaneados`.
- (Superado por el plan 43: la ficha es por sección y su id es `seccion:<sección>:<n1>:<título1>…`, ver [[project-histologia-ficha-por-seccion-plan43]].) El `idArchivo` de la ficha por corte era `ficha:<n>:<enlace>:<título>:<sección>:<urlDatos>`, **no** `ficha:<enlace>` como decía el plan: el resolutor del SW sólo recibe el `idArchivo` y necesita el título final (corregido por `completarEscaneo`) para el `![[…png]]`. `n` empareja la ficha con su `foto:<n>`.
- El SW no tiene `DOMParser`: el resolutor lee la página con regex (`imagenesConEnlace`) y `fichaMd.js` (puro) se comparte con el popup.

**Where the plan se quedó corto (evidencia para tanda):**
- Decía 15 secciones; la página trae **16** (las 75 cortes salen de 16 `<span>` en mayúsculas dentro de `<p>`).
- Decía que los dos banners enlazan a `/catedra`; en la medición el banner de contenido **no tiene enlace** y el logo («Site home», `=w16383`) enlaza al sitio. La regla «`<img>` dentro de `<a>` externo» los descarta igual.
- El plan pedía «el SW reintenta una vez con URL renovada» (RN-12): `procesadorCola.ts` ya trata 403 de un adjunto como `bloqueo` y resuelve la URL de nuevo en cada intento, así que no hubo código de reintento.
- Las páginas `gallery/` aceptan `?page=` igual que `galleryview/`; el título sale de `<p id="title-N">` (no hace falta cruzar `annotations`), con `page` 1-based (el visor hace `num = page - 1`).
- `http://www.google.com/url?q=` (sin `s`) aparece en el enlace de histomap: decodificar cualquier `google.com/url`.

**Why:** el plan se escribió con mediciones por `curl`; lo que sólo se ve desde la extensión (M-1) lo midió `obra` con `playwright-cli run-code` sobre el service worker (`page.context().serviceWorkers()[0].evaluate`).
**How to apply:** en un portal nuevo con campos que el resolutor necesita y el SW no puede reconstruir, ponerlos en el `idArchivo`.
