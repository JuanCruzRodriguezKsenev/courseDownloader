---
name: feedback-radio-impacto-portal
description: Un plan que cambia cuántos o qué ítems emite el escaneo de un portal tiene que listar sitio/inyeccion.test.js y sitio/registro.test.ts en el radio de impacto
metadata:
  type: feedback
---

Si un plan cambia el contrato de ítems de un portal (cuántos emite el escaneo, sus `idArchivo`, sus `texto`), el radio de impacto nombra **`sitio/inyeccion.test.js`** (cuenta los ítems del escaneo inyectado) y **`sitio/registro.test.ts`**, además de los tests del adaptador.

**Why:** se omitió dos veces (plan 32 y plan 43); las dos `obra` lo tuvo que tocar fuera del plan (en el 43, 20 → 13 ítems).
**How to apply:** al escribir el §Radio de impacto de un plan de `sitio/<portal>/`, `grep -rn "<portal>" sitio/*.test.*` y listar lo que salga.
