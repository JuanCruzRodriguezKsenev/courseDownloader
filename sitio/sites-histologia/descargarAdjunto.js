/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: RESOLUCIÓN DE ADJUNTOS (V1.1.0)
 * ==========================================================================
 * CHANGELOG v1.1.0:
 * - [HISTOLOGÍA UNLP] Plan 43: `seccion:<…>` reemplaza a `ficha:<…>` (una ficha `.md` por sección,
 *   con un bloque por corte; los títulos viajan en el id y el resto se relee al bajar). La lectura
 *   de la página de la cátedra se comparte con `foto:`. `imagenesConEnlace` se conserva como
 *   export y delega en `cortesConEnlace`.
 * CHANGELOG v1.0.0:
 * - [HISTOLOGÍA UNLP] Nace con el portal (plan 41). Resuelve dos prefijos:
 *   `foto:<n>` → la URL VIGENTE de la imagen n de la página de microfotografías (vuelve a leer
 *   la página al bajar: la URL de imagen vence, RN-4/RN-12), y
 *   `ficha:<…>` → una `data:` URI con el `.md` del corte (RN-6).
 * ==========================================================================
 *
 * Corre en el service worker: sin DOM, así que la página se lee con regex. Un 403 de la
 * imagen NO se trata acá: el procesador de cola lo clasifica solo (`tipoPortal: "bloqueo"`,
 * pausa) y, como la URL se pide de nuevo en cada intento, reanudar ya la renueva (RN-12).
 */

import {
  armarSeccionMd,
  decodificarEntidades,
  esHistologyGuide,
  extraerDatosSlideview,
  extraerGaleria,
  indiceDeGaleria,
  leerIdSeccion,
  markdownADataUri,
  urlDeAnotacion,
} from "./fichaMd.js";

const URL_LISTADO = "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias";

function fallo(paso, detalle, extra) {
  const e = new Error(`[sites-histologia] ${paso}: ${detalle}`);
  if (extra) Object.assign(e, extra);
  return e;
}

function fechaLocalHoy() {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, "0");
  const d = String(ahora.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Cortes con enlace externo, en orden de página (la posición n de `foto:<n>`): `{ src, enlace }`.
 * Mismo criterio que el scraper: una <img> de la cátedra dentro de un <a> cuyo destino
 * (decodificado de google.com/url?q=) no es del propio sitio. El `enlace` va tal cual, con x,y,z.
 */
export function cortesConEnlace(html) {
  const cortes = [];
  for (const m of String(html).matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*?)<\/a>/gi)) {
    const img = /<img\s[^>]*src="([^"]*sitesv-images[^"]*)"/i.exec(m[2]);
    if (!img) continue;
    let destino;
    try {
      const u = new URL(decodificarEntidades(m[1]), URL_LISTADO);
      destino = /(^|\.)google\.com$/.test(u.hostname) && u.pathname === "/url" ? new URL(u.searchParams.get("q") ?? "") : u;
    } catch {
      continue;
    }
    if (destino.hostname === "sites.google.com") continue;
    cortes.push({ src: decodificarEntidades(img[1]), enlace: destino.href });
  }
  return cortes;
}

/** URLs de las imágenes con enlace externo, en orden de página. */
export function imagenesConEnlace(html) {
  return cortesConEnlace(html).map((c) => c.src);
}

// Lee la página de microfotografías con la política de errores de siempre: 401/403 es
// `bloqueo` (pausa), otro !ok es `rechazo`, y una caída de red queda sin tipo (la clasifica el daemon).
async function leerPaginaCatedra(signal) {
  try {
    const resp = await fetch(URL_LISTADO, { credentials: "include", signal });
    if (resp.status === 401 || resp.status === 403) {
      throw fallo("adjunto", `la página de la cátedra respondió ${resp.status}`, { tipoPortal: "bloqueo" });
    }
    if (!resp.ok) {
      throw fallo("adjunto", `la página de la cátedra respondió ${resp.status}`, { tipoPortal: "rechazo" });
    }
    return await resp.text();
  } catch (e) {
    if (e && e.tipoPortal) throw e;
    if (signal?.aborted) throw e;
    throw fallo("adjunto", `no se pudo leer la página de la cátedra: ${e?.message ?? e}`);
  }
}

const LIMITE_PARALELO = 6;

// Texto de una página de histologyguide.com, o null si falla (RN-13); relanza si se abortó.
async function leerPaginaHg(url, signal) {
  try {
    const resp = await fetch(url, { signal });
    return resp.ok ? await resp.text() : null;
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
}

const SIN_DATOS = { tejido: "", tincion: "", descripcion: "" };

// Tejido, tinción y descripción de un corte según su enlace; `capitulos` es la caché por ruta
// de páginas de capítulo (promesas) dentro de una misma resolución. Un host ajeno no se pide (RN-7, RN-14).
async function datosDelCorte(enlace, capitulos, signal) {
  if (!enlace || !esHistologyGuide(enlace)) return SIN_DATOS;
  let u;
  try {
    u = new URL(enlace);
  } catch {
    return SIN_DATOS;
  }
  let urlDatos = "";
  if (/^\/slideview\//.test(u.pathname)) {
    urlDatos = `https://histologyguide.com${u.pathname}`;
  } else if (/^\/(galleryview|gallery)\//.test(u.pathname)) {
    const ruta = `https://histologyguide.com${u.pathname}`;
    if (!capitulos.has(ruta)) capitulos.set(ruta, leerPaginaHg(ruta, signal));
    const html = await capitulos.get(ruta);
    if (html === null) return SIN_DATOS;
    const { anotaciones } = extraerGaleria(html);
    const i = indiceDeGaleria(enlace, anotaciones.length);
    if (!anotaciones[i]) return SIN_DATOS;
    urlDatos = urlDeAnotacion(anotaciones[i]);
  }
  if (!urlDatos) return SIN_DATOS;
  const html = await leerPaginaHg(urlDatos, signal);
  return html === null ? SIN_DATOS : extraerDatosSlideview(html);
}

const DescargarAdjuntoSitesHistologia = {
  /**
   * @param {string} idArchivo `foto:<n>` o `seccion:<…>`
   * @param {AbortSignal} [signal]
   * @param {Record<string, string>} [_credenciales]
   * @returns {Promise<string>} URL o `data:` URI
   */
  async resolver(idArchivo, signal, _credenciales) {
    if (!idArchivo) {
      throw fallo("adjunto", "el ítem no trae idArchivo", { tipoPortal: "rechazo" });
    }

    if (idArchivo.startsWith("foto:")) {
      const n = Number(idArchivo.slice("foto:".length));
      if (!Number.isInteger(n) || n < 1) {
        throw fallo("adjunto", `posición de imagen inválida: ${idArchivo}`, { tipoPortal: "rechazo" });
      }
      const html = await leerPaginaCatedra(signal);
      const url = imagenesConEnlace(html)[n - 1];
      if (!url) {
        throw fallo("adjunto", `la imagen ${n} no está en la página`, { tipoPortal: "rechazo" });
      }
      return url;
    }

    if (idArchivo.startsWith("seccion:")) {
      const s = leerIdSeccion(idArchivo);
      if (!s) {
        throw fallo("adjunto", `id de ficha ilegible: ${idArchivo}`, { tipoPortal: "rechazo" });
      }
      const cortesPagina = cortesConEnlace(await leerPaginaCatedra(signal));
      if (!s.cortes.some((c) => cortesPagina[c.n - 1])) {
        throw fallo("adjunto", "ninguno de los cortes de la sección está en la página", { tipoPortal: "rechazo" });
      }

      const capitulos = new Map();
      const bloques = new Array(s.cortes.length);
      let siguiente = 0;
      const trabajador = async () => {
        while (siguiente < s.cortes.length) {
          const i = siguiente++;
          const { n, titulo } = s.cortes[i];
          const enlace = cortesPagina[n - 1]?.enlace ?? "";
          const datos = await datosDelCorte(enlace, capitulos, signal);
          // el título es el del id (el de `completarEscaneo`), no el <h1> del visor
          bloques[i] = { ...datos, titulo, enlace };
        }
      };
      await Promise.all(Array.from({ length: Math.min(LIMITE_PARALELO, s.cortes.length) }, trabajador));

      return markdownADataUri(armarSeccionMd({ seccion: s.seccion, cortes: bloques, fecha: fechaLocalHoy() }));
    }

    throw fallo("adjunto", `prefijo de idArchivo no soportado: ${idArchivo}`, { tipoPortal: "rechazo" });
  },
};

globalThis.DescargarAdjuntoSitesHistologia = DescargarAdjuntoSitesHistologia;
export { DescargarAdjuntoSitesHistologia };
export default DescargarAdjuntoSitesHistologia;
