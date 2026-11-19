# 0022 — El editor de destino lee y escribe el índice de la raíz del portal activo

**Fecha**: 2026-11-19
**Estado**: Aceptada
**Complementa a**: [ADR-0019](0019-raiz-por-portal-y-backend-decide-lo-descargado.md) (decisión 2, raíz por portal) y [ADR-0018](0018-raiz-en-la-boveda-indice-versionado.md) (raíz en la bóveda, índice versionado). No supera ninguno.
**Diseño de ejecución**: plan 42, `~/Boveda/Proyectos/courseDownloader/Planes/42 - El editor de destino sigue la raíz de cada portal.md`.

## Contexto

ADR-0019 (decisión 2) dio a cada portal una raíz propia en `config_usuario.json` (`raices[portal]`), y el backend lee el índice de **esa** raíz. El editor 🗂️ (`backend/adopcion/editor.js`) seguía conociendo sólo `opts.raiz` (`RAIZ_FACULTAD`): con Histología (plan 41) y una raíz propia fuera de la bóveda, el editor listaba y guardaba asociaciones en el índice de la Facultad, y el portal leía otro índice. Todo quedaba «sin asociar» para siempre.

## Decisión

1. **La raíz del editor sale del curso activo** (`?curso=<sitio>:<id>`, que el popup ya manda en el GET y que el HTML reenvía en el POST vía `location.search`). Si `raices[sitio]` existe, esa es la raíz; si no, o si no hay `?curso=`, `opts.raiz`. Función `raizDeCursoActivo` en `backend/adopcion/editor.js`; lee `raicesPorPortal` de `config.js`, que comparte memoria con el editor porque corre dentro del proceso del backend.
2. **Cada raíz tiene su índice y el editor sólo muestra los cursos de esa raíz.** Los cursos vistos se filtran por `raiz del portal === raiz del editor` antes de calcular estado, armar filas y guardar. Sin el filtro, el editor de un portal mostraría y guardaría los cursos de otro en el índice equivocado.
3. **La convención de dos niveles no cambia** (`facultad/materia`); no se agrega soporte de un nivel.
4. **Fuera de alcance**: modo TSV, `aplicar.js`, `generar.js` y `migrar-omitidos.js`, que siguen con `RAIZ_FACULTAD`.

## La excepción que se nombra

ADR-0018 fijó que el índice vive en la bóveda y se versiona. Eso sigue valiendo para Facultad (Classroom, Moodle, Mate C, IDEAS). Esta decisión **abre la excepción de índices fuera de la bóveda**: un portal con `raices[portal]` fuera de ella (hoy Histología) tiene su `.course-downloader.json` en esa carpeta, sin versionar. ADR-0018 no lo prohibía para otros portales, pero tampoco lo preveía.

## Consecuencias

- **A favor**: el editor escribe donde el portal lee; Classroom y los demás no cambian.
- **En contra**: con una raíz tipo `~/Descargas`, el editor lista como materia toda carpeta de dos niveles.
