---
name: project-editor-raiz-por-portal-plan42
description: Plan 42, el editor 🗂️ sigue la raíz del portal del curso activo (ADR-0022); dónde el plan se quedó corto
metadata:
  type: project
---

Editor de destino (`backend/adopcion/editor.js`) lee/escribe el índice de `raicesPorPortal[sitio]` (si no, `opts.raiz`) según `?curso=`, y filtra los cursos vistos por raíz. Compuerta: 97 archivos / 1463 tests. Rama `editor-raiz-por-portal`, `1845073` + `6df22f4`.

**Dónde el plan se quedó corto:** decía usar `raizDeDestino(sitio)` con caída a `opts.raiz`, pero para Classroom devuelve `RAIZ_FACULTAD` (no `opts.raiz`) y los tests con raíz temporal habrían tocado la Bóveda real. Se usó `raicesPorPortal[sitio] || opts.raiz`. Y el §3 (reenviar `curso` en el POST) ya estaba: `editor.html` usa `location.search` en todos los fetch.

**How to apply:** en tests de backend que dependan de `config.js`, fijá con `establecerRaizDePortal` y borrá la clave de `raicesPorPortal` en `afterEach`. Antes de decir «el HTML tiene que cambiar», grep `location.search`. El plan ahorraba trabajo si hubiera dicho «medí si el POST ya manda curso».
