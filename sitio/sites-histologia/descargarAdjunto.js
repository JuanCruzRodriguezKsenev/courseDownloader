/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: RESOLUCIÓN DE ADJUNTOS (V1.0.0)
 * ==========================================================================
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
  armarFichaMd,
  decodificarEntidades,
  esHistologyGuide,
  extraerDatosSlideview,
  leerIdFicha,
  markdownADataUri,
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
 * URLs de las imágenes con enlace externo, en orden de página (la posición n de `foto:<n>`).
 * Mismo criterio que el scraper: una <img> de la cátedra dentro de un <a> cuyo destino
 * (decodificado de google.com/url?q=) no es del propio sitio.
 */
export function imagenesConEnlace(html) {
  const urls = [];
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
    urls.push(decodificarEntidades(img[1]));
  }
  return urls;
}

const DescargarAdjuntoSitesHistologia = {
  /**
   * @param {string} idArchivo `foto:<n>` o `ficha:<…>`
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
      let html;
      try {
        const resp = await fetch(URL_LISTADO, { credentials: "include", signal });
        if (resp.status === 401 || resp.status === 403) {
          throw fallo("adjunto", `la página de la cátedra respondió ${resp.status}`, { tipoPortal: "bloqueo" });
        }
        if (!resp.ok) {
          throw fallo("adjunto", `la página de la cátedra respondió ${resp.status}`, { tipoPortal: "rechazo" });
        }
        html = await resp.text();
      } catch (e) {
        if (e && e.tipoPortal) throw e;
        if (signal?.aborted) throw e;
        throw fallo("adjunto", `no se pudo leer la página de la cátedra: ${e?.message ?? e}`);
      }
      const url = imagenesConEnlace(html)[n - 1];
      if (!url) {
        throw fallo("adjunto", `la imagen ${n} no está en la página`, { tipoPortal: "rechazo" });
      }
      return url;
    }

    if (idArchivo.startsWith("ficha:")) {
      const f = leerIdFicha(idArchivo);
      if (!f) {
        throw fallo("adjunto", `id de ficha ilegible: ${idArchivo}`, { tipoPortal: "rechazo" });
      }

      // Tejido, tinción y descripción: si el destino no responde o no es histologyguide.com, la
      // ficha se escribe igual con título y enlace (RN-7, RN-13).
      let datos = { tejido: "", tincion: "", descripcion: "" };
      if (f.urlDatos && esHistologyGuide(f.urlDatos)) {
        try {
          const resp = await fetch(f.urlDatos, { signal });
          if (resp.ok) datos = extraerDatosSlideview(await resp.text());
        } catch (e) {
          if (signal?.aborted) throw e;
        }
      }

      return markdownADataUri(
        armarFichaMd({
          titulo: f.titulo,
          seccion: f.seccion,
          enlace: f.enlace,
          tejido: datos.tejido,
          tincion: datos.tincion,
          descripcion: datos.descripcion,
          fecha: fechaLocalHoy(),
        })
      );
    }

    throw fallo("adjunto", `prefijo de idArchivo no soportado: ${idArchivo}`, { tipoPortal: "rechazo" });
  },
};

globalThis.DescargarAdjuntoSitesHistologia = DescargarAdjuntoSitesHistologia;
export { DescargarAdjuntoSitesHistologia };
export default DescargarAdjuntoSitesHistologia;
