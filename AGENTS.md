# AGENTS.md

This file provides guidance to coding agents when working with code in this repository. It is the
**single home for the rules**, in the cross-agent `AGENTS.md` convention — Claude Code, Codex,
Cursor and Copilot all read it. `CLAUDE.md` is a pointer to this file and holds nothing of its own;
edit here, never there.

> ## 🔎 Por dónde empezar, y qué mirar antes de tocar nada
>
> **Este archivo no lleva estado.** Tres punteros, y el estado vive en el doc de cada uno —
> que es lo que hace que no haya que editar acá cada vez que algo se mergea (ADR-0007; hogares
> movidos por ADR-0020):
>
> - **Trabajo en revisión, fuera de `main`** → `~/Boveda/Proyectos/courseDownloader/Ramas en revisión.md`. **Suele haber algo
>   esperando verificación en Chrome**; ese doc dice qué, qué hay que mirar, cuál es el build
>   cargado en `.output/chrome-mv3/` y cómo aislarlo si algo falla. Leelo antes de empezar: si
>   `main` no es lo último, trabajar sobre `main` duplica trabajo ya hecho.
> - **Backlog** → `~/Boveda/Proyectos/courseDownloader/Deuda.md` §🔴 Abierto, que es el backlog entero.
> - **Estado por fase de la re-arquitectura** → `~/Boveda/Proyectos/courseDownloader/Diseños/rearquitectura-diseno.md` §Estado de
>   avance, y su §Cómo retomar esto en una sesión nueva.
>
> **Por dónde empezar a leer**: `docs/architecture.md`.
>
> **⚠️ Si levantás el backend en una máquina nueva**: la raíz de descargas vive en
> `backend/config_usuario.json`, **gitignoreada**, así que no viaja con el clon. La extensión la
> **lee**, no la manda. Si el servidor arranca con la carpeta por defecto (`Downloads/CourseDownloader`,
> salvo que ya exista `Downloads/RamonNet_Turbo`, que se sigue usando) en vez de tu carpeta real,
> reelegila desde el popup (📂) — si no, bajás a otro lado *y* el "ya descargado" te da el curso
> entero por no bajado.
>
> ### Lo que este proyecto cobra caro, y conviene saber antes de tocar nada
>
> **Los tests no ven lo que importa.** El corte 7 costó cuatro arreglos que ningún test podía ver;
> el escaneo por API destapó **once** más — siete al construir (cinco objetos-identidad armados a
> mano con dos campos, incluido el propio bucle de descarga, que anulaba el arreglo entero) y
> cuatro al bajar el primer PDF. De ahí sale la regla, no de la ceremonia: **una rama por corte, y
> no se mergea sin probarlo en Chrome.**
>
> Tres patrones que ya se cobraron varias veces cada uno:
>
> 1. **Cada eje nuevo desborda la clave de identidad**, y el síntoma es silencioso (un ítem
>    desaparece cuando otro termina; una clase se re-descarga para siempre). Antes de agregar algo
>    a lo que la extensión enumera: ¿dos de ellas pueden compartir clave? → ADR-0014.
> 2. **Medir desde una pestaña miente sobre el service worker**: el navegador manda `Origin`,
>    `Referer` y cookies solo, y el SW no manda ninguno. Tres 401/403 distintos salieron de ahí.
>    La mentira también corre al revés: desde la extensión viajan las cookies y el portal puede
>    contestar con `Cross-Origin-Resource-Policy`, que bloquea el `fetch` (Classroom: la sonda del
>    popup) aunque desde una pestaña resuelva (detalle en `~/Boveda/Proyectos/courseDownloader/Diseños/portal-google-classroom-diseno.md` §8).
> 3. **Un predicado que filtra por extensión filtra más de una cosa.** Aflojar `endsWith(".mp4")`
>    para que entraran los PDF dejó entrar también los `.part`, y eso marcaba como descargada la
>    clase que se estaba bajando.
> 4. **Ante un síntoma visual, buscá lo DECLARADO antes de teorizar.** Un "parpadea" o un "tarda
>    en desaparecer" se persiguió durante cinco commits por el CSS del scroll —ancho de la barra,
>    renderizador, canal reservado— y era `animation: fadeIn 0.25s` puesta sobre las tarjetas de
>    esa misma región, a la vista en `styles/list.css`. **250 ms es tiempo, no un frame**: si algo
>    dura, `grep -rn "animation\|transition"` sobre las hojas involucradas va PRIMERO. El síntoma
>    se manifestaba sobre la barra de scroll y la causa no la tocaba.
>
> **Lo que la suite no puede ver**: el empaquetado, el orden de carga de los globals, el núcleo de
> `popup.js` y cualquier efecto cuyo destino no sea el popup. Los 7 puntos a mirar →
> `~/Boveda/Proyectos/courseDownloader/Diseños/rearquitectura-diseno.md` §Verificación en navegador.

## Cómo responderle al dueño de este repo

- **Bullets, no prosa.** Cortos, concisos, directos, con indentación jerárquica cuando hay subgrupos.
- **Un bullet por hecho**, con su archivo y línea adentro del bullet.
- **Pocos.** El formato solo no alcanza — bullets jerárquicos pero largos siguen siendo mucho texto, y ya lo pidió dos veces por eso.
  - Techo ~10-12 bullets. Pasado eso: lo esencial, y ofrecer el resto ("hay N hallazgos más, te los listo?").
  - Un bullet = una línea, dos como mucho. Si necesita tres, va en sub-bullets o se corta.
  - Sin secciones `##` en una respuesta normal; eso ya es un informe.
- **La excepción, y es la única**: que pida explícitamente *"redactá un informe"* o *"ampliá"*.
- Sigue valiendo explicar el contexto **antes** de ofrecer opciones — pero en bullets.

## Project Overview

Course Downloader (Turbo Edition) is a Manifest V3 Chrome/Brave browser extension that bulk-downloads HLS-streamed recorded classes — and their PDF attachments — from three learning portals. It scrapes or queries the class listing, resolves each class's HLS `.m3u8` manifest, downloads and decrypts (AES-128-CBC) the `.ts` fragments concurrently, and streams the decrypted fragments to a companion local Bun backend server running on `http://localhost:3001`, which assembles them on disk. **That backend lives in `backend/`, in this same repo**, since 2026-08-12 (ADR-0015) — it used to be a separate repo, and the split let a contract change (`x-file-name`) land as two unlinked commits whose skew fails *silently* (`Atlas.pdf.mp4`). It is still another runtime: a separate Bun process, started by `backend/iniciar.bat`, sharing no code — only the HTTP contract in `docs/deployment.md`. It has its own `backend/package.json` (`"type": "module"`, because the root one declares no `type`) and its own ESLint block with Node+Bun globals. **Don't confuse `backend/` (the server) with `core/backend/` (the client that talks to it).** The extension was named *RamonNet Video Downloader* until the fusion; both halves of that name had gone stale — it serves three portals, and `TipoContenido` is `"video" | "adjunto"`. **The extension is compiled** (since 2026-08-02, Phase 3 of the re-architecture): WXT + Vite bundle it into `.output/chrome-mv3/`, which is the folder loaded in the browser — *not* the repo root. `manifest.json` is no longer hand-written; it is generated from `wxt.config.ts`. ADR-0001 (no bundler) is superseded by ADR-0008. **The core is now TypeScript and lives in `core/`** — ports, download queue, HLS engine, connection daemon, popup state, backend client, failure history and pure utilities; `plataforma/` holds the Chrome side of every port, and `sitio/<portal>/` everything about each portal — **there are three since 2026-09-12**: `sitio/ramonnet/`, `sitio/anatomy-by-chris/` (Hotmart Club) and `sitio/google-classroom/`. `chrome.*` does still appear outside `plataforma/`, deliberately — the inventory (by API, not by file) is in `docs/architecture.md` §Las capas, and you want it before touching Phase 7 or 8. What is still vanilla JS — **and the list matters, because `allowJs` is `false` and it's exactly which files are `.js` that sizes every migration slice**: `popup.js` (the orchestrator), `renderers.js`, `background.js` (now mostly wiring), **each** site adapter's `.js` siblings (**ten files now**: three for Ramón Net, four for Anatomy and three for Classroom), **every `popup/features/*.js`** (the count is deliberately not written here — it has drifted three times in a week and was wrong twice; get it with `ls popup/features/*.js | grep -v test`, the same rule the test counts follow), and the **two entrypoints** (`entrypoints/background.js` + `entrypoints/popup/main.js` — that last pair is why `tsc` skips the whole import graph; see the `allowJs` section below).

## Proyecto

- Extensión MV3 para Chrome/Brave, personal y nunca publicada, que baja clases HLS y adjuntos de varios portales (Ramón Net, Anatomy, Classroom, Google Sites, tres Moodle).
- TypeScript en `core/`, `plataforma/` y `sitio/`; JS vanilla y islas Preact en el popup; WXT + Vite; Vitest, ESLint 9 y `tsc`; pnpm.
- Backend Bun en `backend/` (`localhost:3001`), que arma los archivos en disco. El detalle está en `## Project Overview`.

## Comandos

```bash
pnpm install                                   # primero, en un clon o worktree nuevo: genera .wxt/ (postinstall)
pnpm run dev                                   # WXT en modo watch con HMR, fuentes legibles
pnpm run build                                 # → .output/chrome-mv3/ (la carpeta que se carga en Chrome)
pnpm exec vitest run popup/features/queue.test.js   # un archivo
pnpm exec vitest run -t "<test name>"          # un test
HOME=~/.local/share/courseDownloader/home-prueba bun backend/server.js   # backend con una raíz de prueba, sin tocar la real
```

No hay base de datos: el estado vive en `chrome.storage` (`docs/data-model.md`). `pnpm run zip` existe y no tiene uso (ver `## Development Workflow`).

## Verificación

**La compuerta: los cuatro, en verde, antes de empezar y antes de entregar.** Los números esperados están **sólo** en `docs/testing.md` §Baseline:

```bash
pnpm test --exclude '.worktrees/**' --exclude '.claude/worktrees/**'   # Vitest, una corrida
pnpm run lint                                  # ESLint 9; un warning nuevo también es regresión
pnpm exec tsc --noEmit                         # typecheck limpio
pnpm run build                                 # compila a .output/chrome-mv3/
```

Trampas:

- **Worktrees dentro del repo.** No hay `vitest.config.*` y ESLint ignora `.worktrees/**` pero no `.claude/worktrees/**`. Si existe un worktree de agente, `pnpm test` corre sus tests y `eslint .` lo lintea. Hay que pasar los `--exclude`, o borrar el worktree.
- **Un worktree recién creado no tiene `node_modules`.** Corré primero `pnpm install --frozen-lockfile`.
- **La compuerta no cubre `backend/`**, que no tiene tests ni `tsc` (ver `## Development Workflow`).
- **Lo que la suite no ve se verifica en Chrome.** La sesión de Playwright usa `cd ~/.local/share/courseDownloader && playwright-cli -s=verif open --config=pw.json <url>`, y carga la `.output/chrome-mv3/` del checkout principal. Los puntos que hay que mirar están en `Diseños/rearquitectura-diseno.md` §Verificación en navegador.

## Mapa de docs

El trabajo de este proyecto vive en la bóveda, no en `docs/`. Se busca **primero ahí**: `~/Boveda/Proyectos/courseDownloader/` (tarjeta: `courseDownloader.md`).

- **Estado:** `Estado.md` (lo mantiene `obra`). **Trabajo fuera de `main`, con su checklist de verificación en Chrome:** `Ramas en revisión.md`; léelo antes de empezar, `main` puede no ser lo último.
- **Deuda / backlog:** `Deuda.md`, §Abierto es el backlog entero; el resto son registros fechados.
- **Specs:** `Specs/<tema>/spec.md` (reglas `RN-n`, criterios `AC-n`) y `assumptions.md`.
- **Planes:** `Planes/NN - <nombre>.md`. Los ejecutados y anteriores al 2026-09-30, en `~/Boveda/Archivo/courseDownloader/Planes/`.
- **Informes:** `Informes/<nombre del plan>.md`. Lo escribe `obra` al terminar un plan y se lee al abrir la ronda siguiente: ahí están los hallazgos.
- **Diseños:** `Diseños/`. Antes de tocar el área, leer el que corresponda:
  - `alertas-y-bloqueo-diseno.md` antes de tocar el popup (cuatro reglas: una región, un dueño; contrato del bloqueo; el botón dice lo que hace; la selección sigue al filtro);
  - `escaneo-api-anatomy-diseno.md` antes de tocar el escaneo o la cola (§El bloqueante: las 7 colisiones de identidad, ADR-0014);
  - `portal-anatomy-by-chris-diseno.md` (algoritmo de `resolverManifiesto`, contrato de la API, trampas del scraper) y `portal-google-classroom-diseno.md` (el tercer portal, decisiones D1-D13, §8 y registros §9-§11);
  - `rearquitectura-diseno.md` (el «cómo» del núcleo/adaptadores y la regla de `allowJs`, §Estado de avance y §Cómo retomar), `fusion-monorepo-diseno.md`, `copy-generico-diseno.md`, `notificaciones-fallos-diseno.md`, `ROADMAP.md`.
- **Se queda en el repo:** `README.md`, este `AGENTS.md` (y `CLAUDE.md`, puntero), la referencia del código (`docs/architecture.md`, `data-model.md`, `patterns.md`, `coding-standards.md`, `contributing.md`, `deployment.md`, `security.md`, `testing.md`, `tech-stack.md`), el how-to vigente (`docs/multisitio-diseno.md` §Cómo escribir un portal nuevo, `docs/medicion-de-portales.md`, `docs/preact-migration.md`, `docs/marca-diseno.md` y `docs/marca/`), los ADR (`docs/adr/`), los RFC (`docs/proposals/`, hoy no hay) y las fixtures (`docs/muestras/`, local y gitignorada). También `.claude/agent-memory/`.
- **Rutas viejas:** los ADR y las notas de `.claude/agent-memory/` citan `docs/plan-*`, `docs/specs/…`, `docs/ramas-en-revision.md` y `docs/*-diseno.md` de antes de la mudanza (2026-10-13). La tabla de equivalencias está en `~/Boveda/Proyectos/courseDownloader/Diseños/Mudanza de docs 2026-10-13.md`.
- **Al terminar un plan:** el informe va a `Informes/`, el estado a `Estado.md`; el `Mapa de docs` no se edita por cada merge.

## Restricciones

- **No se publica nunca** en la Chrome Web Store. No se ponderan la revisión de la tienda, la óptica de permisos ni el empaquetado (ver `## Documentation as Code`, al final).
- **No se editan** `.output/`, `.wxt/` (artefactos), `manifest.json` (se genera desde `wxt.config.ts`) ni un ADR existente: una decisión que cambia lleva un ADR nuevo.
- **Los números de la compuerta viven sólo en `docs/testing.md`.** No se copian acá ni en otro lado.
- **`sitio/nuevo sitio/` y `descargas/` son evidencia gitignorada, no código.** Se stagea por ruta, nunca con `git add -A`.
- **Política de video por portal:** sólo Ramón Net y Anatomy descargan video. Classroom, los Moodle y Google Sites guardan un acceso `.md`.
- **`main` se usa a diario.** Nada se mergea sin probarlo en Chrome.

## Referencias

- Tarjeta y trabajo del proyecto: `~/Boveda/Proyectos/courseDownloader/` (ver `## Mapa de docs`).
- Escenarios ocultos de verificación: `~/Boveda/Sistema/Escenarios/courseDownloader/`.
- Perfil de Playwright y `HOME` de prueba: `~/.local/share/courseDownloader/` (`pw.json`, `home-prueba/`).
- Medir un portal nuevo: `docs/medicion-de-portales.md`. Escribir uno: `docs/multisitio-diseno.md` §Cómo escribir un portal nuevo.
- Repo remoto: GitHub, por HTTPS con `gh`.

## Documentation as Code

`docs/` es la fuente de verdad de la **referencia del código**; el trabajo vive en la bóveda (ver `## Mapa de docs`). It is maintained with the same discipline as source code — a PR that changes storage shape, IPC contracts, or business logic updates the relevant doc in the same PR (see `docs/contributing.md` for the checklist). Docs also follow a **DRY / single-source-of-truth convention**: each concept has one canonical doc; everything else summarizes + links rather than re-explaining (rationale in `docs/adr/0007-dry-docs-canonical-homes.md`, the actionable rule + canonical-homes map in `docs/contributing.md`). When adding docs, don't paste an explanation that already lives elsewhere — link it. `README.md` remains the accurate end-user install guide and is not superseded by `docs/` — they serve different audiences.

Start at **`docs/architecture.md`**. Full map:
- `docs/architecture.md` — system overview, execution zones, the layer map, end-to-end download flow, and **§Qué hace cada archivo, y qué regla respeta: the canonical, per-file detail of what every module contains** (§Execution contexts below is only the digest of rules, and points here).
- `docs/tech-stack.md` — why each technology was chosen, alternatives rejected.
- `docs/data-model.md` — `chrome.storage.local`/`.session` schema (this project's equivalent of a DB schema).
- `docs/patterns.md` — the patterns actually implemented in code (IPC dispatch, state ownership split, worker pool, ad-hoc circuit breaker, etc.).
- `docs/coding-standards.md` — naming conventions, file version-header convention, module-export pattern.
- `docs/contributing.md` — local dev setup, debugging, PR checklist.
- `docs/testing.md` — testing strategy, coverage narrative, and the **baseline of the 4 verifications**. Canonical home for every one of those numbers; nothing else repeats them.
- `docs/security.md` — permission rationale and the untrusted-scraped-content rule.
- `docs/deployment.md` — extension distribution + the companion Bun backend contract.
- `docs/adr/` — immutable Architectural Decision Records. Never edit an existing ADR; a changed decision gets a new ADR that marks the old one superseded (see `docs/adr/README.md`).
- `docs/preact-migration.md` — live status of the incremental Preact-islands migration of the popup (which islands are done/next, the DOM-boundary rule, and a recipe for adding one). See also ADR-0006.
- `docs/multisitio-diseno.md` — el "cómo" de una extensión que sirve N portales (decisión → ADR-0010). **Si venís a escribir un portal nuevo, andá directo a su §Cómo escribir un portal nuevo**: cinco pasos, ninguno toca `core/`, `plataforma/` ni la UI. El resto es la historia, el mapa de consumidores medido y los cinco puntos de acoplamiento — leelo antes de tocar la capa de sitio.
- Specs (el **qué** de una funcionalidad antes de planificarla: `spec.md` con reglas `RN-n` y criterios `AC-n`, y su traza `assumptions.md`, escritos con la skill `spec`) → `~/Boveda/Proyectos/courseDownloader/Specs/<tema>/`; el resto del trabajo (estado, deuda, planes, diseños), en `## Mapa de docs`.
- `docs/marca-diseno.md` — la identidad visual "Resaltador": paleta de los dos temas, logo (maestro en `docs/marca/logo.svg`), wordmark, y el mapeo a `styles/variables.css`. **Hogar canónico de cualquier color de marca**; plan 27 aplicado (identidad e interfaz; en revisión en Chrome). La referencia visual es `docs/marca/referencia.html`.

Security rule (operational summary — full policy and rationale in `docs/security.md`): scraped/third-party text must never be interpolated into `.innerHTML` unescaped. Since Preact island #4 the live list renders through `<TarjetaEstado>`/`<FilaClase>` (`listaClases.preact.js`), so escape at the `window.ListaClases` view-model boundary that feeds them. The original `popup.js` XSS is fixed (2026-07-16).

**This is a personal extension — it is never going to be published to the Chrome Web Store.** It's loaded unpacked, for a single user. Treat that as a design constraint, not a "not yet": **do not weigh Web Store review, permission optics toward unknown users, or packaging/signing** when evaluating trade-offs. (It already flipped one decision — see ADR-0009, where "one build per portal" was dropped in favour of a runtime site registry.) What *does* still carry full weight: real security around scraped content (`docs/security.md`), and that the extension is used daily and must not be left broken.

## Development Workflow

The extension is built with WXT (`pnpm run build` → `.output/chrome-mv3/`). Vitest + ESLint + `tsc` cover the source.

**The gate — run all four before starting work, and they must all be green**: the exact commands and their traps are in `## Verificación`; the expected numbers are in `docs/testing.md`, never repeated here.

**The gate does not cover `backend/` the way it covers the extension, and that asymmetry is easy to assume away now that both live in one repo.** Only lint reaches it — `pnpm run lint` runs `eslint .`, so the Bun server is under the same net (its own block in `eslint.config.js`, Node + `Bun` globals, no rule loosened). `pnpm test` does not: **the backend has no tests.** `pnpm exec tsc --noEmit` does not either: it isn't in `tsconfig.json`'s `include`, and it's plain `.js` besides. So a change in `backend/` that breaks the HTTP contract is caught by **nothing** but the browser — which is exactly the failure mode ADR-0015 exists for (`Atlas.pdf.mp4`), moved from "two repos" to "one repo, one gate that only half-applies". Verify a contract change end-to-end in Chrome, per `~/Boveda/Proyectos/courseDownloader/Diseños/fusion-monorepo-diseno.md` §5.

Day-to-day commands → `## Comandos`. `pnpm run zip` (WXT store bundle) exists and there is no reason to run it: this extension is loaded unpacked and never published (the constraint stated just above this section), so `pnpm run zip` has no consumer. It is not part of the gate and producing a `.zip` is not a build check — `pnpm run build` is.

The bullets below are the *why* behind each.

**On a fresh clone, `pnpm install` comes first — and not only for `node_modules`.** `tsconfig.json` extends `./.wxt/tsconfig.json`, and `.wxt/` is a gitignored build artifact generated by the `postinstall` hook (`wxt prepare`). Skip the install and `pnpm exec tsc --noEmit` fails on the missing base config, which reads like a broken repo rather than a missing step.

**The package manager is pnpm, not npm** (since 2026-08-12; pinned by `"packageManager"` in `package.json`, lockfile `pnpm-lock.yaml`, and `package-lock.json` must not come back). **This matters more than a package manager usually does, because pnpm re-runs `install` before every script**: an install that exits non-zero takes down all four gate commands at once, and the error you see names neither pnpm nor the real cause. Two things hold it up, both non-obvious and both already paid for — the full version is `docs/contributing.md` §Las dos trampas de pnpm, and don't re-derive them:

- **`vite` is declared by hand in `devDependencies`.** It is a *peer* of WXT that npm used to auto-install silently; pnpm doesn't. Remove it and WXT falls back to the Vite 5 that Vitest drags in, and `wxt prepare` dies with `vite.createRunnableDevEnvironment is not a function`. **Two Vite copies coexisting is correct here**, not a duplicate to clean up: 8.x for WXT, a nested 5.x for Vitest.
- **`allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml`.** pnpm 10+ blocks dependency install scripts by default. Note the key: pnpm 11 reads `allowBuilds` from that file and **silently ignores** the `pnpm.onlyBuiltDependencies` in `package.json` that most documentation still shows.

That same `pnpm-workspace.yaml` deliberately declares no `packages:` — `backend/` has a `package.json` but is not a workspace member (other runtime, no dependencies, started on its own).

- **Run tests**: `pnpm test` (single run) or `pnpm run test:watch`. To run one file/test: `pnpm exec vitest run core/util/texto.test.ts` or `pnpm exec vitest run -t "<test name>"`. **There is no `vitest.config.*` in the repo** — the suite runs on Vitest's defaults, which means the `node` environment: a test that touches the DOM (a `popup/features/` feature, any Preact island) needs `// @vitest-environment jsdom` as its own docblock at the top of the file, or it dies with `document is not defined` (about half the suite carries one — copy it from any sibling test). Modules are ES modules that also publish their object as a global side-effect (`globalThis.X = X; export default X`) — the export feeds the bundler and the tests, the global keeps ~200 existing call-sites working untouched. See `docs/coding-standards.md`. Tests sit next to what they cover, so `git ls-files '*.test.*'` is the inventory — don't look for a list here. **What the suite covers and what it deliberately doesn't → `docs/testing.md`, the canonical home for both the counts and the coverage narrative.**
- **Lint**: `pnpm run lint` (ESLint 9 flat config, rules `no-undef`/`no-unused-vars`/`eqeqeq`; `.ts` goes through typescript-eslint). When you add a new cross-file global (a `globalThis.X` consumed elsewhere), add it to `globalesDelProyecto` in `eslint.config.js` or `no-undef` will false-positive. **A new *warning* is a regression here, not just an error** — the baseline is clean on both, and that's the part worth knowing before you shrug one off. The numbers themselves → `docs/testing.md`.
- **Typecheck**: `pnpm exec tsc --noEmit` (must stay clean). TypeScript is pinned to 5.x on purpose — typescript-eslint does not support TS 7 yet, and losing lint on the migrating core is worse than the compiler's speed gain. **`tsconfig.json`'s `include` list is what it actually covers, and that is not automatic**: `allowJs` is `false` and both entrypoints are `.js`, so `tsc` skips them and with them the whole import graph — **a folder of `.ts` that isn't listed passes the gate green with nobody looking at it**, which has already happened for months at a time. **Don't read `entrypoints/**/*` in the list as coverage**: it's there and contributes nothing; that line is the trap, not the escape from it. So: when a migration puts `.ts` under a new root, add it to `include` in the same change and confirm with `pnpm exec tsc --noEmit --listFiles`. Which folders are covered today, and the measured file count → `docs/testing.md`.
- **Load/reload the extension**: `pnpm run build`, then `chrome://extensions/` → "Developer mode" → "Load unpacked" → select **`.output/chrome-mv3/`** (loading the repo root no longer works). Re-run the build and click reload after each change, or use `pnpm run dev` for WXT's watch mode with HMR.
- **Reproducir un estado de la UI que dura milisegundos o exige romper algo real** → el **banco de pruebas**, `verificacion/modoVerificacion.js`. Se enciende con **una línea**: `BANCO_DE_PRUEBAS = true` al final de `entrypoints/popup/main.js`, `pnpm run build`, y aparece un 🧪 en la cabecera del popup (o **F9**). Graba todo texto que pasa por el loader/estado/botón con hora, demora el escaneo para poder leer los carteles, y fuerza las caídas de servidor e internet, la cola pausada en sus cinco tipos, el escaneo vacío o colgado y el onboarding de cada portal. **Apagado no cuesta nada**: la bandera es una `const` literal y Vite se lleva el módulo entero en el tree-shaking (medido: mismo tamaño de bundle y cero rastros). Lo que **no** puede hacer está en la cabecera del módulo y conviene leerlo antes de confiar en él — sobre todo que las caídas simuladas sólo afectan al popup, no al service worker. Vivió en una rama descartable y se perdió dos veces; por eso ahora vive en el código.
- **Debug the popup**: right-click the extension icon → "Inspect popup" (or open it and press F12). Note the whole popup graph is bundled into one chunk (`.output/chrome-mv3/chunks/popup-*.js`) and **`wxt build` emits no sourcemaps** — for anything beyond a stack trace, use `pnpm run dev`, which serves readable sources with HMR.
- **Debug the service worker**: on `chrome://extensions/`, click "service worker" (or "Inspect views: service worker") under this extension to get DevTools for `background.js` and the engine it drives (`core/hls/hlsEngine.ts`).
- **Companion backend required for actual downloads**: Turbo Mode (`modoTurboBun`) is hardcoded to `true` throughout the codebase, meaning fragments are always streamed to the local Bun backend rather than assembled in-browser. Without the Bun server running on port 3001, downloads will fail at the streaming step — start it with `backend/iniciar.bat` (it lives in this repo since ADR-0015) before testing end-to-end downloads. It needs Bun installed; `pnpm install` does nothing for it, since it has no dependencies.
- **Not shipped, don't edit as if it were live code**: `wxt.config.ts` is the authority on the manifest, and `.output/` on what the browser loads (both `.output/` and `.wxt/` are gitignored build artifacts — never edit them). `prototype/preact-serverConnection/` is a standalone, throwaway demo (its own vendored Preact copy) that proved out ADR-0006 — it duplicates connection-feature logic and is intentionally *not* kept in sync with `popup/features/serverConnection.js`. `.agents/skills/` + `skills-lock.json` are vendored agent skills (`chrome-extensions` from `googlechrome/modern-web-guidance`, `frontend-design` from `anthropics/skills`); consult `.agents/skills/chrome-extensions/references/` for MV3 API questions (service worker lifecycle, `declarativeNetRequest`, storage, popup UI) instead of guessing. **And `sitio/nuevo sitio/` is not an adapter**, despite sitting where every other child of `sitio/` is one: it's ~4 MB of saved HTML captured from Hotmart Club while measuring the second portal — evidence for `~/Boveda/Proyectos/courseDownloader/Diseños/portal-anatomy-by-chris-diseno.md`, untracked, not source. Don't import it, don't lint it, and don't take it as a half-written portal. **`descargas/` is the same kind of thing** — the three `medicion-*.json` that `~/Boveda/Proyectos/courseDownloader/Diseños/escaneo-api-anatomy-diseno.md` measures from (`/v1/navigation`, los materiales, la corrida completa), sitting at the repo root where every sibling *is* source, and with a name that reads like the download code (`plataforma/chrome/descargas.ts`). Both are gitignored by path (`.gitignore` says why), which is the *only* thing standing between a `git add -A` and ~4 MB of saved HTML in a commit — so if you add a third pile of evidence, ignore it in the same change, and prefer staging by path anyway.
- **Opening a PR**: `.github/PULL_REQUEST_TEMPLATE.md` encodes the docs-as-code checklist (storage shape → `data-model.md`; new IPC action → `architecture.md`/`patterns.md`; architectural decision → new ADR; scraped-content handling → `security.md`; debt resolved → mark it in `~/Boveda/Proyectos/courseDownloader/Deuda.md`). Fill it rather than replacing the body.
- The test/lint baselines are hand-maintained and live in **one place: `docs/testing.md`** (§Baseline de las verificaciones). When you add tests or a new file, update them there in the same change — the same rule the docs get. Don't re-state a count in this file; the whole point of the single home is that it can't drift against a copy.
- A legacy non-Turbo code path (in-browser blob assembly via the `offscreen` document + `chrome.downloads`) still exists in `background.js`/`plataforma/chrome/descargas.ts` but is currently unreachable (`establecerModoTurbo` forces `true`). Why the two paths exist → `docs/tech-stack.md` §Por qué Bun.

## Architecture

### Where files live after the WXT migration (Phase 3)

Sources stayed at the repo root (`srcDir: '.'`); only **entrypoints** and **verbatim-copied assets** moved. The things that used to be at the root and are now gone (or moved) are the usual source of confusion:

- **`manifest.json`** → generated from `wxt.config.ts`. Edit the config, never the output.
- **`popup.html`** → `entrypoints/popup/index.html` (asset paths in it are relative, hence the `../../` prefixes).
- **The `<script>`/`importScripts` load order** → replaced by the *import order* in the two entrypoints. **The two no longer work the same way**, and that's the thing to get right when adding a module:
  - `entrypoints/popup/main.js` — **injects and mounts** (Phases 7b/7c): `iniciarPopup(deps)`, plus `montar(root, deps)` for the three islands that depend on a service. Since Phase 8a its import order is **no longer load-bearing for the popup's own modules** — features and island bridges travel by `import`, so the bundler's graph resolves them. **The one thing still order-dependent is the site adapters** (`sitio/<portal>/*.js`, **both** portals since cut 7), which must be imported first because their globals are read lazily by everything else. Note the two entrypoints import *different* subsets of each adapter — the popup takes `scraper.js` (it injects it into the tab) and not `resolverManifiesto.js`, which is the service worker's. **`descargarAdjunto.js` follows the same logic and lands on the SW side only**: the signed URL it returns lives one hour, so asking for it at scan time would expire it before use. Get any of that wrong and the popup breaks at runtime with nothing to warn you.
  - `entrypoints/background.js` — **injects instead** (Phase 7a): it calls `iniciarServiceWorker(deps)` with named dependencies, so order stopped mattering and a missing piece is an `undefined` in the call, not a `ReferenceError` mid-download. **Keep that call in the entrypoint's top level** — never inside `defineBackground`'s callback or behind an `await`, or MV3 loses the listeners on a cold start.
- **`public/`** is copied verbatim into the output: `public/offscreen/` (the legacy offscreen document) and **one dNR ruleset per portal** — `public/sitio/<portal>/rules.json`, each referenced by that path from `wxt.config.ts`, so registering a portal that needs network rules means a new file *and* a new entry there. Files there are *not* bundled — they can't use ES imports and must stay self-contained.

### Where the CSS lives

One rule, because breaking it fails silently: a new UI region needs `styles/components/<nombre>.css` **plus** its `@import` line in `popup/globals.css` — miss the second and the file is never bundled, with no error anywhere. Layout, cascade order and the islands' inline-vs-stylesheet split → `docs/architecture.md` §Popup ("El CSS: una sola cadena de `@import`"). The generic-vs-site split Phase 6c designed here was evaluated and dropped → `~/Boveda/Proyectos/courseDownloader/Diseños/rearquitectura-diseno.md` §Registro de la Fase 6c.

### When a migration forces a file into TypeScript (the `allowJs` rule)

`allowJs` is `false`, so **a `.ts` file cannot import a `.js` file** — the constraint that sizes every migration slice. It turns on *who instantiates the module*, not on what the module does: if `plataforma/composicion.ts` has to import it, moving it onto a port forces TypeScript **in the same slice**; if the port reaches it through `ctx` (popup features) or as a global (what an entrypoint loads), it can stay JavaScript and the slice stays small. Two corollaries bite before you cut — a module that lets `composicion.ts` publish its global makes that global appear **later** in the load chain (nobody may consume it at module-evaluation time, and the bundler won't tell you), and the constraint runs both ways (`composicion.ts` can't import `background.js` either).

**Read `~/Boveda/Proyectos/courseDownloader/Diseños/rearquitectura-diseno.md` before cutting** — it's the canonical home for this rule, its corollaries and the worked cases (which slice each one forced, and what the measurement missed). What isn't optional there: **measure the slice before executing it.** All four times that got skipped the slice turned out to be a different size than the plan said.

### Execution contexts — the rules that bite

The extension runs in isolated JS contexts (popup / service worker / offscreen — plus the portal's own tab, where the scraper is injected) that share no memory and talk only through ports: `PuertoMensajeria` (IPC, over `chrome.runtime`), `PuertoAlmacenamiento` (over `chrome.storage`, local + session) and `PuertoProgramador` (over `chrome.alarms`, the auto-heal tick). **What each file contains and why → `docs/architecture.md` §Qué hace cada archivo, y qué regla respeta**; the zone and layer tables are in the same doc, and the migration history in `~/Boveda/Proyectos/courseDownloader/Diseños/rearquitectura-diseno.md`. What follows is only what you can get wrong without reading them:

- **IPC goes through `PuertoMensajeria`, never `chrome.runtime` directly.** `enviar()` awaits a reply and rejects on channel failure; `notificar()` is fire-and-forget and never rejects — pick one per call-site, deliberately. The `chrome.runtime.lastError` reads still in `popup.js` belong to its `tabs`/`scripting` callbacks; that's how every callback-style `chrome.*` API reports errors, not an IPC leak.
- **Storage goes through `PuertoAlmacenamiento`.** There is no `chrome.storage` in the project outside `plataforma/chrome/almacenamiento.ts`, and it should stay that way. Downloads only ever happen in the service worker, whose queue (`core/cola/procesadorCola.ts`) keeps the active download in the session scope (`SessionState`) and the queue/progress in the local one.
- **Scheduling goes through `PuertoProgramador`, never `chrome.alarms`.** It is not "a timer with another face": in MV3 the service worker suspends and takes any `setInterval` with it, while an alarm survives and **wakes the worker**. That is the whole reason the auto-heal works.
- **`chrome.*` does still live outside `plataforma/`, and that residue is not a to-do.** The three ported APIs are gone everywhere else, but `notifications`/`tabs`/`windows`/`scripting` and the legacy `downloads`/`offscreen` path never got a port on purpose. **Count it by API and only after filtering comments** — every `chrome.` hit in `core/`, `sitio/*.ts` or `popup/features/` is prose, not a call, and counting by file has already invented work that didn't exist. The inventory (which API, which file, which port is pending) → `docs/architecture.md` §Las capas.
- **Connection state has one owner: the `Conexion` daemon.** Never add an ad-hoc `/api/health` call or internet-HEAD probe anywhere else — read `Conexion.get()` or subscribe.
- **A new UI concern is a feature, not a free function in `popup.js`** — `Feature.crear(ctx)`, dependencies through `ctx` (`nodos`, callbacks, `ctx.mensajeria`, `ctx.sitio`). What's left in `popup.js` (init + wiring + render/scraping/IPC orchestration) is the end state ADR-0005 defines, and `scraping` is explicitly **not** to be extracted. Gotcha if you touch filters: `filtrosActivos` travels **by reference** in `ctx`, because `popup.js` still mutates it.
- **A new Preact island's DOM boundary must be a region the vanilla code holds no `nodos.*` references to** (stale refs) — read `docs/preact-migration.md` before adding one.
- **The site is a property of the item, not of the build** (ADR-0010). `sitio/ramonnet/config.ts` describes *its* portal and nothing more; **which portal is active is `sitio/registro.ts`'s call** — `resolverPorUrl()` for the active tab, `obtener(sitioId)` for anything that outlives the tab. **Never re-add a `SitioActivo`-style alias inside a portal's config**: that was exactly the shape in which ADR-0009 sat "decided but not built" for two days. And know the distinction that bites: a **missing** `sitioId` is pre-multi-site data and resolves to the legacy portal; a **present but unregistered** one is an orphan and must not resolve — conflating them either skips a real user's whole queue or downloads with the wrong adapter, both silently. That rule lives in **one** place, the `sitios` export of `plataforma/composicion.ts`, shared by the SW and the popup so they cannot diverge (`docs/multisitio-diseno.md` §La trampa del corte 3). The next bullet's `identidadClase` is a second shared export of that same root for that same reason — two exports, one motive; don't "consolidate" them into a local helper. And a descriptor's **`id` is data, not a label**: it's the on-disk folder name (`raíz/<id>/<materia>/`) and half of every class's identity (`<id>|<titulo>`), so changing it later means migrating storage *and* moving files — pick it deliberately when you register a portal.
- **Un ítem se identifica por `(portal, módulo, tipo, título)`, y eso vive en un solo módulo**: `core/cola/identidadClase.ts`, inyectado al SW y al popup (ADR-0014). Reemplazó a todos los `a.titulo === b.titulo` del proyecto y esa comparación no puede volver. **Los cuatro campos existen porque cada eje nuevo desbordó la clave anterior, y siempre en silencio**: con dos portales, terminar una descarga sacaba de la cola a su homónima del otro (nunca se bajaba, sin error); con un portal de **dos niveles**, lo mismo intra-portal — Anatomy tiene 7 títulos que viven en dos módulos a la vez (`Miologia 1..6`, `Irrigación`), distinto video y distinta carpeta, una sola clave; y un **adjunto** comparte portal, módulo y título con el video del que cuelga. Dos reglas que no son detalle: **el módulo es el ORIGEN, jamás la carpeta de destino** (si fuera el destino, activar el override del input le cambiaría la identidad a los 103 ítems de una), y **el `tipo` cae en `"video"`** para todo lo persistido de antes. No hubo migración: la clave se calcula; lo único que la guarda es el espejo de progreso, cuya lectura migra **dos** formatos viejos. Ojo con el tercer caso de `sitioId` que el bullet anterior no cubre: **presente pero no registrado** cae al id crudo, así dos huérfanos del mismo portal muerto siguen comparándose entre sí. **Y la clave es sólo la mitad: la otra es que todo mensaje IPC sobre un ítem lleve los cuatro campos**, con dos síntomas distintos según cuál falte — sin `sitioId` la clave se atribuye al portal legado y le pega al ítem equivocado (fue el `clase_guardada_ok` que rebajó la misma clase para siempre); sin `modulo`/`tipo` no matchea nada y la operación **no hace nada, en silencio** (fue `remover_item_de_cola`: "Remover" no removía). Construir el corte destapó cinco lugares que armaban la identidad a mano con dos campos, incluido el propio bucle de descarga — ninguno lo detecta `tsc`, son objetos literales válidos. **Heurística: si estás escribiendo `{ titulo: x.titulo, sitioId: x.sitioId }`, pará; eso ya no es una identidad.** Caso completo → `docs/patterns.md` §IPC; decisión → ADR-0014. **Y el patrón, que sobrevive a esta clave: antes de agregar cualquier cosa a lo que la extensión enumera, preguntá si dos de ellas pueden compartir clave y si los mensajes que las nombran alcanzan para distinguirlas.**
- **The chosen faceta is per-portal** (ADR-0012). Storage went from `facetaElegida` (one value) to **`facetasElegidas`, a `{ [sitioId]: valor }` map**, read *only* through `AppState.facetaElegidaDe(sitioId)` / `fijarFacetaElegida(sitioId, valor)` — the accessors exist precisely so nothing can go back to treating the choice as a single value. Touch the map directly and you re-open the bug: pick "Cátedra A" in one portal, switch to another whose values are comisiones 1–3, and `aplicarFiltrosCruzados` hides **every class**, with nothing in the console and nothing on screen. `PuertoSitio.faceta.claveEstado` was deleted in the same change (`DescriptorFaceta` went 12 → 11 members; the port itself stayed at 11 then, and is **23 since 2026-11-19**: `completarEscaneo?` entered — optional, the popup's second scan stage for what the tab cannot read —, and **22 since 2026-10-10**: `sugerenciaFueraDeListado?` and `textoOfertaTodos?` entered; earlier `escaneoCancelable` entered — optional, the scan answers a cancel order; earlier `esPortada` entered — optional for multi-course homepages; earlier `instruccionEscaneo` entered — the one member that is *copy*, because the onboarding sentence it holds describes a flow that differs per portal — and `topeEscaneoMs` right behind it, the ceiling the scan's watchdog reads).
- **Si un portal se autentica con un token de su pestaña, eso toca Capa 1** (ADR-0013). La cookie de sesión viaja sola y no necesita nada; un token de `localStorage` **no**, porque quien resuelve el manifiesto es el service worker y por diseño no tiene pestaña. El mecanismo ya existe y es genérico: el scraper lo devuelve en `ResultadoEscaneo.credenciales`, se guarda **por portal** en `core/estado/credencialesPortal.ts` (clave `credencialesPortal`, escrita por el popup y leída por el SW — tercer export compartido de `composicion.ts`, por el mismo motivo que `sitios` e `identidadClase`) y vuelve como tercer parámetro de `resolverManifiesto`. **No lo hagas viajar con la clase ni con el ítem**: la credencial es de la sesión del usuario en el portal, no de un video, y por ítem se duplica en storage y envejece por separado. El bucle las lee **por ítem al bajar**, no al arrancar la ráfaga, que es lo que hace que re-escanear renueve el token de toda la cola a mitad de camino. Y es la primera credencial que esta extensión guarda: la regla de no loguearla nunca está en `docs/security.md`.
- **`resolverManifiesto` devuelve una playlist de MEDIOS, nunca un master multi-variante.** `hlsEngine` no los distingue —toma toda línea sin `#` como fragmento— así que ante un master baja el `.m3u8` de la variante creéndolo un `.ts` y le manda al backend un archivo de KB **sin un error en ningún lado**. Si el portal sirve un master, el adaptador elige la variante. (Ramón Net nunca lo destapó: su plantilla apunta directo a una playlist de medios.) **Y cuando elige, elige por rango, no por igualdad**: *el escalón más alto cuyo `RESOLUTION` no pase del tope del portal; si ninguno baja de ahí, el más chico*. Una búsqueda exacta ("dame 720") se rompe el día que el CDN mueva la escalera, y se rompe hacia el peor lado — devolver el master, que es justamente el fallo silencioso de la primera mitad de este bullet. Los topes: Anatomy **720p** (`sitio/anatomy-by-chris/config.ts`, escalera medida 240/360/540/720/1080 — no hay 480); Ramón Net **480p** hardcodeado en la plantilla de URL, sin master que recorrer.
- **Site-specific constants go in `sitio/<portal>/config.ts`**, never inline in a feature or in the engine; one enters `PuertoSitio` only if something *outside* `sitio/` reads it. The flip side: don't re-add portal vocabulary to `Utils`, `HlsEngine` or `Conexion`, which are generic now. **The one exception is the next bullet** — the injected scraper cannot reach `config.ts` at all.
- **`Scraper.escanearAulaVirtual` (`sitio/ramonnet/scraper.js`) runs in the portal's tab, not in the extension**, so it must stay **self-contained and serializable** — no extension global, not even a module-level constant of its own file; everything travels through `args`. Hoisting a selector out of it into `config.ts` — the move the previous bullet otherwise asks for — breaks scanning at runtime and **nothing catches it**: not the bundler, not lint, not `tsc`, not the suite. Verify in the browser. Full rule → `docs/architecture.md` §Capa 2. Exception: multi-course scanning sends progress directly to the SW via `chrome.runtime.sendMessage` ([ADR-0016](docs/adr/0016-escaneo-inyectado-avisa-al-sw.md)).
- **Each portal's `.js` siblings need their *own* global names** (three for Ramón Net, four in Anatomy and three in Classroom). Ramón Net's publish `ParserTitulos`/`Scraper`/`ResolverManifiesto` **unqualified**, and its `config.ts` reads them via `declare const` — the only way a `.ts` can consume a `.js` under `allowJs: false`. A second adapter that copies those names has the last-evaluated entrypoint **overwrite all three**, and the symptom is one portal scraping or parsing with the other's adapter: silent, and the same class of bug ADR-0010 prevents in the data, entering through the namespace instead. Use `ParserTitulos<Portal>` etc. and declare them in `globalesDelProyecto` (`eslint.config.js`) or `no-undef` flags them. Recipe → `docs/multisitio-diseno.md` §Cómo escribir un portal nuevo.
- **`ErrorBackend.tipoBackend: "rechazo"` means 4xx only** (skip the class), never 5xx (pause + auto-heal). That distinction is the bug-400 fix; it's a type now, not a comment.
- **The download loop's failure classification has six branches and the order is load-bearing** (`core/cola/procesadorCola.ts`): user cancel → `"sesion"` → backend 4xx `"rechazo"` → portal `"rechazo"` → portal `"bloqueo"` → anything else. The first five are classified **before** asking the connection daemon, because the daemon would mislabel every one of them. Each branch exists because of a real bug; read the module header before touching it. **The rule that separates the two portal branches is per-class vs systemic, not the status code**: a 404 on one lesson skips that class and the queue continues; a 401/403 (token, `Referer`, CDN hotlink) hits all of them, so it pauses — skipping a systemic failure would empty the whole queue one class at a time, silently. And the heuristic's fallback is `"desconocido"`, never `"internet"`: it only runs when the daemon just measured the network as fine, so naming a network cause there was a lie the user could read (that was the 2026-08-07 bug — a CDN 403 shown as "se perdió la conexión a internet", plus an auto-heal that retried it every 12 s forever). **Don't add another `msg.includes()` there** — a failure you can classify gets typed at its origin, the way the site adapters and `bunClient` do.
- **Progress has two destinations, not one**: the IPC to the popup *and* `actualizarConsolaBackend`, the bar in the Bun server window — which is the only one the user sees with the popup closed. Losing the second breaks nothing, so nothing catches it (that happened in Phase 6b; it has a test now).
- **A module that gets decoupled from `chrome.*` is instantiated in `plataforma/composicion.ts`**, the composition root — and since Phase 7c it publishes **exactly one global**, `Utils`, kept only because the site adapter's `.js` siblings read it. A *sibling* module (a feature, an island bridge) is not injected at all: it travels by `import` (Phase 8a), because it isn't a swappable adapter. The exception is anything a test needs to double — the three island bridges `serverConnection.js` consumes go through `ctx` for exactly that reason. Everything else is a named export that an entrypoint injects. **Adding a `globalThis.X` there is walking the migration backwards**; if a new consumer needs something, it takes it as a parameter. Same for `globalesDelProyecto` in `eslint.config.js`: re-declaring a service there silently re-enables reading it off `globalThis`, and it was `no-undef` — not the measurement — that caught the last real reader.

### State ownership split

State is intentionally split, not shared: **`AppState`** (popup, `chrome.storage.local`) owns the scraped class list + UI selection/filters; **`SessionState`** (service worker, `chrome.storage.session`) owns the active download's runtime state. They reconcile only via the `obtener_estados_en_progreso` IPC round-trip — the popup must never assume its cached per-class `estado` is current without it. Full schema + invariants → `docs/data-model.md`; the ownership pattern and its rationale → `docs/patterns.md` §State ownership split.

### Naming conventions

Identifiers, comments, and log messages throughout the codebase are written in Spanish (matching the target platform's locale — e.g. `ráfaga` = "burst"/download run, `cola` = queue, `cátedra` = course section A–D, `frenado suave` = graceful pause, `rafaga` = active download burst). Match this convention when adding new code rather than switching to English.

### File-level version headers

Most files carry a version-numbered docstring banner at the top (e.g. `V5.6.0`) with a changelog of recent fixes. When making a non-trivial fix or behavior change to one of these files, follow the existing pattern: bump the version and add a `CHANGELOG` bullet describing the fix, rather than leaving the change undocumented.

### Key domain-specific behavior to preserve

- **Title parsing** (`sitio/ramonnet/parserTitulos.js` — `formatTitleStructured` / `clasificarCatedraYCarpeta`, reached via the injected descriptor's gates (`sitio.parsearTitulo` / `.clasificarCarpeta`); was in `shared/utils.js` until v6.0.0, a file that no longer exists): derives the canonical filename + cátedra/folder from messy scraped titles. It's the most regression-sensitive logic in the project (regex order matters) — if a change silently mis-files or mis-names classes, look here. Mechanism, the `>12` date heuristic, and the classification order → `docs/patterns.md` §Sanitización de nombres de archivo y parsing de títulos.
- **M3U8 resolution** (`ResolverManifiesto.resolver`, `sitio/ramonnet/resolverManifiesto.js` — was `HlsEngine.extraerEnlaceMaestroM3u8Clasico` until 2026-08-02): fragile against upstream markup changes by construction, and its regex fallbacks degrade *silently* (they can resolve another class's video instead of failing). **If downloads start bringing the wrong video, look here first, not at the engine** — the engine only ever receives the already-resolved URL. Mechanism and the four consequences → `docs/architecture.md` §Capa 2.
- **`resolverManifiesto` must return a *media* playlist, never a multi-variant master** — the rule, the silent failure mode and the per-portal caps are in §Execution contexts above, and they belong there because this is **a property of the engine, not of the portal that found it**: it outlives Anatomy by Chris, and the next portal whose CDN serves a master inherits it.
- **`declarativeNetRequest`** — one ruleset per portal, and they do opposite things. Ramón Net's (`public/sitio/ramonnet/rules.json`) *blocks* `bunnyinfra.net` image/xhr/other requests — intentional, not a bug (rationale → `docs/security.md` permisos). Anatomy by Chris's (`public/sitio/anatomy-by-chris/rules.json`) *rewrites* the `Referer` to `https://hotmart.com/` on XHR to `cf-embed.play.hotmart.com/embed/`, and it is **load-bearing for downloading**: without it the embed fetch comes back 401 and the class fails.
