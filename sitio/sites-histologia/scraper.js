/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: SCRAPER (V1.2.0)
 * ==========================================================================
 * CHANGELOG v1.2.0:
 * - [HISTOLOGÍA UNLP] Plan 44: `completarEscaneo` lee también el `<h1>` de cada página `slideview`
 *   (RN-5, `corregirTitulos`), deja los nombres literales del sitio (`nombreSeguro`, sale
 *   `limpiarTituloCorte`), aplica el sufijo de repetidos sobre TODAS las fotos (RN-10 global) y
 *   propone la ruta de cada ítem en `destinoSugerido`: `Microfotografías/NN <sección>/imágenes/…`
 *   para las fotos y `Microfotografías/NN <sección>/<sección>.md` para la ficha (RN-8, RN-17).
 * CHANGELOG v1.1.0:
 * - [HISTOLOGÍA UNLP] Plan 43: una ficha `.md` por SECCIÓN. `escanearListado` emite una imagen por
 *   corte y, al final, una ficha por sección con cortes (`seccion:<sección>:<n>:<título>…`).
 *   `completarEscaneo` corrige los títulos desde las `foto:`, aplica el sufijo de repetidos
 *   (RN-10) por sección, siempre, y reescribe el id de cada ficha. Sale `aplicarCorte`.
 * CHANGELOG v1.0.0:
 * - [HISTOLOGÍA UNLP] Nace con el portal (plan 41). Dos etapas, porque el escaneo corre en la
 *   pestaña de Google Sites y histologyguide.com no manda CORS (medido):
 *     1. `escanearListado` (inyectado en la pestaña, autocontenido): lee la página de
 *        microfotografías y emite, por cada imagen con enlace externo, DOS ítems: `<título>.png`
 *        y `<título>.md`. Los títulos de los enlaces `galleryview`/`gallery` son provisionales.
 *     2. `completarEscaneo` (en el popup, con permiso de host): corrige esos títulos leyendo la
 *        página de capítulo de histologyguide.com (RN-5, RN-15).
 * ==========================================================================
 */

import {
  SUBCARPETA_IMAGENES,
  armarIdSeccion,
  carpetaDeSeccion,
  esHistologyGuide,
  extraerDatosSlideview,
  extraerGaleria,
  indiceDeGaleria,
  nombreSeguro,
  titulosConSufijo,
} from "./fichaMd.js";

/**
 * Lee la página de microfotografías y devuelve los cortes.
 * ⚠️ Función serializable inyectada en la pestaña mediante chrome.scripting.executeScript:
 * NO puede referenciar nada de afuera —ni los imports de este archivo ni una constante de
 * módulo—; todo lo que usa va adentro. (Verificarlo en el navegador: nada más lo ve.)
 *
 * @returns {Promise<import("../../core/puertos/sitio").ResultadoEscaneo>}
 */
async function escanearListado() {
  const MATERIA = "Histología";
  const ID_CURSO = "microfotografias";
  const origin =
    typeof window !== "undefined" && window.location && /^https:\/\/sites\.google\.com$/.test(window.location.origin)
      ? window.location.origin
      : "https://sites.google.com";
  const URL_LISTADO = `${origin}/view/catedrahistologia/ciclo2026/microfotografias`;

  // Enlace real de un <a>: Google Sites envuelve los externos en google.com/url?q=<destino>.
  function decodificarEnlace(href) {
    let u;
    try {
      u = new URL(href, URL_LISTADO);
    } catch {
      return "";
    }
    if (/(^|\.)google\.com$/.test(u.hostname) && u.pathname === "/url") {
      const q = u.searchParams.get("q");
      if (!q) return "";
      try {
        new URL(q);
      } catch {
        return "";
      }
      return q;
    }
    return u.href;
  }

  // Los enlaces internos del sitio (el logo, el menú) no son cortes (RN-3).
  function esExterno(enlace) {
    try {
      return new URL(enlace).hostname !== "sites.google.com";
    } catch {
      return false;
    }
  }

  function limpiarTitulo(t) {
    return String(t || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  }

  // «TEJIDO CONECTIVO ESPECIALIZADOS» → «Tejido conectivo especializados» (RN-9).
  function normalizarSeccion(t) {
    const m = String(t).replace(/\s+/g, " ").trim().toLocaleLowerCase("es");
    return m.charAt(0).toLocaleUpperCase("es") + m.slice(1);
  }

  // `MH-109-esophagus` → `MH 109 Esophagus`: guiones por espacios y mayúscula inicial en las
  // palabras en minúscula (menos los conectores). Es provisional: el título real es el <h1>.
  function tituloDeCorte(corte) {
    const menores = new Set(["and", "of", "the", "in", "with", "to"]);
    return corte
      .split("-")
      .filter(Boolean)
      .map((p, i) => (/^[a-z]/.test(p) && (i === 0 || !menores.has(p)) ? p.charAt(0).toUpperCase() + p.slice(1) : p))
      .join(" ");
  }

  function tituloProvisional(enlace, seccion, pos) {
    let u;
    try {
      u = new URL(enlace);
    } catch {
      return `${seccion} ${pos}`;
    }
    if (/(^|\.)histologyguide\.com$/.test(u.hostname)) {
      const m = /^\/slideview\/([^/]+)\//.exec(u.pathname);
      if (m) return tituloDeCorte(decodeURIComponent(m[1]));
      return `${seccion} ${pos}`;
    }
    const nombre = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "").replace(/\.[a-z0-9]{1,5}$/i, "");
    return nombre || `${seccion} ${pos}`;
  }

  let html;
  try {
    const resp = await fetch(URL_LISTADO, { credentials: "include" });
    if (!resp.ok) {
      return {
        materia: MATERIA,
        enlaces: [],
        aviso: `No se pudo leer la página de microfotografías de la cátedra (HTTP ${resp.status}).`,
      };
    }
    html = await resp.text();
  } catch (e) {
    return {
      materia: MATERIA,
      enlaces: [],
      aviso: `No se pudo leer la página de microfotografías de la cátedra: ${e && e.message ? e.message : e}`,
    };
  }

  const doc = new DOMParser().parseFromString(html, "text/html");
  const enlaces = [];
  const secciones = new Map(); // nombre normalizado → { seccion, cortes: [{ n, titulo }] }
  let seccion = "";
  let pos = 0;

  // En orden de documento: un <span> en mayúsculas dentro de un <p> abre una sección; cada
  // <img> de la cátedra dentro de un <a> externo es un corte.
  for (const nodo of doc.querySelectorAll("p > span, img")) {
    if (nodo.tagName.toLowerCase() === "span") {
      const t = (nodo.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length > 3 && t === t.toLocaleUpperCase("es") && /\p{Lu}{3}/u.test(t)) seccion = normalizarSeccion(t);
      continue;
    }
    if (!/sitesv-images/.test(nodo.getAttribute("src") || "")) continue;
    const a = nodo.closest("a[href]");
    if (!a) continue;
    const enlace = decodificarEnlace(a.getAttribute("href") || "");
    if (!enlace || !esExterno(enlace) || !seccion) continue;

    pos += 1;
    const titulo = limpiarTitulo(tituloProvisional(enlace, seccion, pos)) || `${seccion} ${pos}`;
    const comun = {
      href: enlace,
      modulo: `${MATERIA} › ${seccion}`,
      tema: seccion,
      cursoId: ID_CURSO,
      cursoNombre: MATERIA,
      tipo: "adjunto",
    };
    enlaces.push({ ...comun, texto: `${titulo}.png`, idArchivo: `foto:${pos}` });
    const clave = seccion.toLocaleLowerCase("es");
    if (!secciones.has(clave)) secciones.set(clave, { seccion, cortes: [] });
    secciones.get(clave).cortes.push({ n: pos, titulo });
  }

  // Una ficha por sección con al menos un corte, en el orden de su primera aparición (RN-6).
  // El id se arma con el mismo formato que `armarIdSeccion` (esta función no puede importar).
  for (const { seccion: nombre, cortes } of secciones.values()) {
    enlaces.push({
      href: URL_LISTADO,
      modulo: `${MATERIA} › ${nombre}`,
      tema: nombre,
      cursoId: ID_CURSO,
      cursoNombre: MATERIA,
      tipo: "adjunto",
      texto: `${nombre}.md`,
      idArchivo: ["seccion", nombre, ...cortes.flatMap((c) => [String(c.n), c.titulo])]
        .map((c, i) => (i === 0 ? c : encodeURIComponent(c)))
        .join(":"),
    });
  }

  if (enlaces.length === 0) {
    return {
      materia: MATERIA,
      enlaces: [],
      aviso: "No se encontraron microfotografías con enlace en la página de la cátedra: puede haber cambiado de estructura.",
    };
  }
  return { materia: MATERIA, enlaces };
}

const LIMITE_PARALELO = 6;
const TOPE_MS = 60000;

/**
 * Segunda etapa del escaneo (RN-5, RN-9, RN-10, RN-15): corrige el título provisional de los cortes
 * leyendo cada página de capítulo (`galleryview`/`gallery`) y cada página `slideview` UNA vez (6 pedidos
 * en paralelo, tope de 60 s); después, sin importar si eso salió bien, deja los nombres literales con
 * el sufijo de repetidos global, numera las secciones, propone la ruta de cada ítem (`destinoSugerido`)
 * y reescribe el id de cada ficha con los títulos finales. Corre en el popup, que con
 * `histologyguide.com` en `host_permissions` sí puede leerlo. **Nunca rechaza**: lo que falla queda
 * con el título provisional (AC-8, RN-13) y el escaneo sigue. Muta y devuelve el mismo resultado.
 *
 * @param {import("../../core/puertos/sitio").ResultadoEscaneo} resultado
 * @param {AbortSignal} [signal]
 */
async function completarEscaneo(resultado, signal) {
  try {
    const enlaces = resultado?.enlaces;
    if (!Array.isArray(enlaces)) return resultado;
    try {
      await corregirTitulos(enlaces, signal);
    } catch {
      /* título provisional (RN-13) */
    }
    aplicarSufijosYFichas(enlaces);
  } catch {
    /* nunca rechaza */
  }
  return resultado;
}

async function corregirTitulos(enlaces, signal) {
  // Un trabajo por página: cada capítulo de galería (varias fotos) y cada `slideview` (una foto o más).
  const porCapitulo = new Map();
  const porSlideview = new Map();
  for (const foto of enlaces) {
    if (!/^foto:\d+$/.test(foto.idArchivo || "") || !esHistologyGuide(foto.href)) continue;
    let u;
    try {
      u = new URL(foto.href);
    } catch {
      continue;
    }
    const url = `https://histologyguide.com${u.pathname}`;
    const grupo = /^\/(galleryview|gallery)\//.test(u.pathname)
      ? porCapitulo
      : /^\/slideview\//.test(u.pathname)
        ? porSlideview
        : null;
    if (!grupo) continue;
    if (!grupo.has(url)) grupo.set(url, []);
    grupo.get(url).push(foto);
  }
  if (porCapitulo.size + porSlideview.size === 0) return;

  const trabajos = [
    ...[...porCapitulo].map(([url, fotos]) => async (sig) => {
      const resp = await fetch(url, { signal: sig });
      if (!resp.ok) return;
      const { anotaciones, titulos } = extraerGaleria(await resp.text());
      for (const foto of fotos) {
        const i = indiceDeGaleria(foto.href, anotaciones.length);
        const titulo = nombreSeguro(titulos[i]);
        if (!titulo || !anotaciones[i]) continue;
        foto.texto = `${titulo}.png`;
      }
    }),
    ...[...porSlideview].map(([url, fotos]) => async (sig) => {
      const resp = await fetch(url, { signal: sig });
      if (!resp.ok) return;
      const titulo = nombreSeguro(extraerDatosSlideview(await resp.text()).titulo);
      if (!titulo) return;
      for (const foto of fotos) foto.texto = `${titulo}.png`;
    }),
  ];

  const limite = new AbortController();
  const temporizador = setTimeout(() => limite.abort(), TOPE_MS);
  const alAbortar = () => limite.abort();
  signal?.addEventListener("abort", alAbortar);

  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < trabajos.length && !limite.signal.aborted) {
      const trabajo = trabajos[siguiente++];
      try {
        await trabajo(limite.signal);
      } catch {
        /* título provisional (RN-13) */
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(LIMITE_PARALELO, trabajos.length) }, trabajador));
  } finally {
    clearTimeout(temporizador);
    signal?.removeEventListener("abort", alAbortar);
  }
}

// RN-10 (global): sobre todas las fotos, en orden de página, los títulos repetidos llevan ` 2`, ` 3`…
// RN-9, RN-17: las secciones se numeran por el orden de sus fichas y cada ítem propone su ruta.
function aplicarSufijosYFichas(enlaces) {
  const fotos = enlaces.filter((e) => /^foto:\d+$/.test(e.idArchivo || ""));
  const finales = titulosConSufijo(
    fotos.map((f) => nombreSeguro(String(f.texto || "").replace(/\.png$/i, "")) || String(f.idArchivo))
  );
  const final = new Map(fotos.map((f, i) => [f, finales[i]]));

  const fichas = enlaces.filter((e) => String(e.idArchivo || "").startsWith("seccion:"));
  const carpetaDe = new Map();
  fichas.forEach((ficha, i) => {
    const seccion = nombreSeguro(ficha.tema) || `Sección ${i + 1}`;
    carpetaDe.set(ficha.tema, { seccion, carpeta: carpetaDeSeccion(i + 1, seccion) });
  });

  for (const f of fotos) {
    f.texto = `${final.get(f)}.png`;
    const c = carpetaDe.get(f.tema);
    if (c) f.destinoSugerido = `${c.carpeta}/${SUBCARPETA_IMAGENES}/${f.texto}`;
  }
  for (const ficha of fichas) {
    const c = carpetaDe.get(ficha.tema);
    const suyas = fotos.filter((f) => f.tema === ficha.tema);
    ficha.idArchivo = armarIdSeccion({
      seccion: ficha.tema,
      cortes: suyas.map((f) => ({ n: Number(f.idArchivo.slice("foto:".length)), titulo: final.get(f) })),
    });
    ficha.texto = `${c.seccion}.md`;
    ficha.destinoSugerido = `${c.carpeta}/${c.seccion}.md`;
  }
}

const ScraperSitesHistologia = {
  escanearListado,
  completarEscaneo,
};

globalThis.ScraperSitesHistologia = ScraperSitesHistologia;
export { escanearListado, completarEscaneo };
export default ScraperSitesHistologia;
