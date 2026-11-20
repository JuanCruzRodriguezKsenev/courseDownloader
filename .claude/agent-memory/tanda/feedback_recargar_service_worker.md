---
name: recargar-service-worker
description: Tras un build, el popup ya usa el código nuevo pero el service worker sigue con el viejo hasta recargar la extensión; síntoma mixto
metadata:
  type: feedback
---

Después de `pnpm run build`, decirle a Juan **explícitamente** que toque ↻ en `chrome://extensions`, y no dar por hecho que lo hizo.

**Why:** el 2026-11-20, con el plan 44, los nombres salieron bien (los propone el popup, que lee los archivos del disco cada vez que se abre) y las fichas salieron con las listas cortadas (las arma el SW, que seguía con el build del 43). Un síntoma mixto así parece un bug del código, y no lo es. Antes, otra trampa: `bun backend/server.js &` falla en silencio si el backend viejo sigue ocupando el 3001 (`ps -eo pid,lstart,args | grep server.js` muestra la hora de arranque).

**How to apply:** ante un resultado de descarga que contradice el código, probar primero la función con la página real (`bun` + el módulo de `sitio/`) y mirar la hora del backend; si el código da bien, es build o backend viejos.
