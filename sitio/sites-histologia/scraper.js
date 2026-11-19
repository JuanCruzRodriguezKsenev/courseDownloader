/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: SCRAPER (V1.0.0)
 * ==========================================================================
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
  armarIdFicha,
  esHistologyGuide,
  extraerGaleria,
  indiceDeGaleria,
  leerIdFicha,
  urlDeAnotacion,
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

  // Los slideview traen la página de datos en el propio enlace (sin la zona x,y,z).
  function urlDatosDe(enlace) {
    try {
      const u = new URL(enlace);
      if (/(^|\.)histologyguide\.com$/.test(u.hostname) && /^\/slideview\//.test(u.pathname)) {
        return `https://histologyguide.com${u.pathname}`;
      }
    } catch {
      /* sin datos */
    }
    return "";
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
    enlaces.push({
      ...comun,
      texto: `${titulo}.md`,
      idArchivo: ["ficha", String(pos), enlace, titulo, seccion, urlDatosDe(enlace)]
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

function limpiarTituloCorte(t) {
  return String(t || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Segunda etapa del escaneo (RN-5, RN-15): reemplaza el título provisional de los cortes de
 * `galleryview`/`gallery` por el real, leyendo cada página de capítulo UNA vez (son ~9, no 24)
 * con 6 pedidos en paralelo y un tope de 60 s. Corre en el popup, que con `histologyguide.com`
 * en `host_permissions` sí puede leerlo. **Nunca rechaza**: lo que falla queda con el título
 * provisional (AC-8, RN-13) y el escaneo sigue. Muta y devuelve el mismo resultado.
 *
 * @param {import("../../core/puertos/sitio").ResultadoEscaneo} resultado
 * @param {AbortSignal} [signal]
 */
async function completarEscaneo(resultado, signal) {
  try {
    const enlaces = resultado?.enlaces;
    if (!Array.isArray(enlaces)) return resultado;

    // Un trabajo por corte de galería, agrupado por la página de capítulo.
    const porCapitulo = new Map();
    for (const e of enlaces) {
      const f = leerIdFicha(e.idArchivo);
      if (!f || !esHistologyGuide(f.enlace)) continue;
      let u;
      try {
        u = new URL(f.enlace);
      } catch {
        continue;
      }
      if (!/^\/(galleryview|gallery)\//.test(u.pathname)) continue;
      const clave = `https://histologyguide.com${u.pathname}`;
      if (!porCapitulo.has(clave)) porCapitulo.set(clave, []);
      porCapitulo.get(clave).push({ ficha: e, f });
    }
    if (porCapitulo.size === 0) return resultado;

    const limite = new AbortController();
    const temporizador = setTimeout(() => limite.abort(), TOPE_MS);
    const alAbortar = () => limite.abort();
    signal?.addEventListener("abort", alAbortar);

    const capitulos = [...porCapitulo.keys()];
    let siguiente = 0;
    const trabajador = async () => {
      while (siguiente < capitulos.length && !limite.signal.aborted) {
        const url = capitulos[siguiente++];
        try {
          const resp = await fetch(url, { signal: limite.signal });
          if (!resp.ok) continue;
          const { anotaciones, titulos } = extraerGaleria(await resp.text());
          for (const { ficha, f } of porCapitulo.get(url)) {
            const i = indiceDeGaleria(f.enlace, anotaciones.length);
            const titulo = limpiarTituloCorte(titulos[i]);
            if (!titulo || !anotaciones[i]) continue;
            aplicarCorte(enlaces, ficha, f, titulo, urlDeAnotacion(anotaciones[i]));
          }
        } catch {
          /* título provisional (RN-13) */
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(LIMITE_PARALELO, capitulos.length) }, trabajador));
    } finally {
      clearTimeout(temporizador);
      signal?.removeEventListener("abort", alAbortar);
    }
  } catch {
    /* nunca rechaza */
  }
  return resultado;
}

// Cambia el título de la ficha y de su imagen (comparten posición `n`) y le da a la ficha la
// página de datos del corte real.
function aplicarCorte(enlaces, ficha, f, titulo, urlDatos) {
  ficha.texto = `${titulo}.md`;
  ficha.idArchivo = armarIdFicha({ n: f.n, enlace: f.enlace, titulo, seccion: f.seccion, urlDatos });
  const foto = enlaces.find((x) => x.idArchivo === `foto:${f.n}`);
  if (foto) foto.texto = `${titulo}.png`;
}

const ScraperSitesHistologia = {
  escanearListado,
  completarEscaneo,
};

globalThis.ScraperSitesHistologia = ScraperSitesHistologia;
export { escanearListado, completarEscaneo };
export default ScraperSitesHistologia;
