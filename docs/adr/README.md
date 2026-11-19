# Architectural Decision Records (ADR)

Registro formal de las decisiones de arquitectura significativas del proyecto.

## Reglas

- **Son inmutables.** Una vez que un ADR está redactado, no se edita ni se borra — ni siquiera para corregir un error de razonamiento descubierto después.
- **Superación, no edición.** Si una decisión cambia, se escribe un ADR **nuevo** con el siguiente número correlativo, que marca explícitamente al anterior como `SUPERSEDED` (superado) en su propio encabezado, y explica el nuevo porqué. El ADR original queda como está, con una nota al pie indicando qué lo superó.
- **Un ADR por decisión.** No mezclar dos decisiones no relacionadas en el mismo archivo.
- **Formato de nombre**: `NNNN-titulo-corto-en-kebab-case.md`, numeración correlativa sin gaps.

## Índice

| # | Título | Estado |
|---|---|---|
| [0001](0001-no-bundler-or-typescript-yet.md) | No introducir bundler ni TypeScript por ahora | Superseded by 0008 |
| [0002](0002-reject-astro.md) | No adoptar Astro | Rechazada |
| [0003](0003-defer-circuit-breaker-and-idempotency-service.md) | Formalizar Circuit Breaker e Idempotency Service | Diferida |
| [0004](0004-defer-result-pattern.md) | No adoptar Result Pattern sin TypeScript | Diferida |
| [0005](0005-feature-driven-popup-split.md) | Reorganización de `popup.js` como feature-driven | Aceptada |
| [0006](0006-adopt-preact-islands-in-popup.md) | Adoptar Preact (islas) en el popup, sin build | Aceptada |
| [0007](0007-dry-docs-canonical-homes.md) | Documentación DRY: un hogar canónico por concepto | Aceptada; superada en parte por [0020](0020-trabajo-en-la-boveda-referencia-en-el-repo.md) |
| [0008](0008-arquitectura-nucleo-adaptadores.md) | Arquitectura núcleo genérico + adaptadores (hexagonal) + TypeScript | Aceptada (diseño) |
| [0009](0009-registro-de-sitios-en-runtime.md) | Selección del sitio en runtime (registro por URL), no una build por portal | Aceptada |
| [0010](0010-el-sitio-es-del-item.md) | El sitio es una propiedad del ítem, no de la build | Aceptada |
| [0011](0011-el-orden-de-la-cola-lo-decide-el-popup.md) | El orden de la cola lo decide el popup: el array **es** el orden | Aceptada |
| [0012](0012-la-faceta-elegida-es-por-portal.md) | La faceta elegida es por portal, y `claveEstado` sale del puerto | Aceptada |
| [0013](0013-credenciales-por-portal.md) | Las credenciales de un portal son suyas y del usuario, no de la clase | Aceptada |
| [0014](0014-identidad-compuesta-de-clase.md) | La identidad de un ítem es (portal, módulo, tipo, título) | Aceptada |
| [0015](0015-un-solo-repo-para-extension-y-backend.md) | La extensión y su backend viven en un solo repo | Aceptada |
| [0016](0016-escaneo-inyectado-avisa-al-sw.md) | Un script inyectado puede avisar al service worker vía IPC | Aceptada |
| [0017](0017-indice-de-destino-en-la-raiz.md) | Índice de destino en la raíz del árbol | Aceptada (1 y 2 superados por 0018) |
| [0018](0018-raiz-en-la-boveda-indice-versionado.md) | La raíz es la bóveda y el índice se versiona | Aceptada |
| [0019](0019-raiz-por-portal-y-backend-decide-lo-descargado.md) | Raíz de destino por portal y el backend decide lo descargado | Aceptada; superada en parte por [0021](0021-destino-ocupado-se-guarda-con-sufijo.md) |
| [0020](0020-trabajo-en-la-boveda-referencia-en-el-repo.md) | El trabajo vive en la bóveda; en el repo, la referencia del código | Aceptada |
| [0021](0021-destino-ocupado-se-guarda-con-sufijo.md) | Destino ocupado por otro contenido: se guarda con sufijo `_N` | Aceptada |
| [0022](0022-editor-sigue-la-raiz-del-portal.md) | El editor de destino lee y escribe el índice de la raíz del portal activo | Aceptada |

Estados posibles: `Propuesta` → `Aceptada` | `Rechazada` | `Diferida` → (eventualmente) `Superseded by NNNN`.
