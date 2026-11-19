/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: CONFIGURACIÓN (V1.0.0)
 * ==========================================================================
 * CHANGELOG v1.0.0:
 * - [HISTOLOGÍA UNLP] Noveno portal (plan 41): las 75 microfotografías de la cátedra de
 *   Histología (Medicina, UNLP), cada una como imagen `.png` + ficha `.md`. Sin video.
 *   Declara destinoPorIndice: true (RN-8), credencialesAdjunto: "include", topeEscaneoMs: 60000
 *   (RN-15) y `completarEscaneo` (segunda etapa en el popup que corrige los títulos).
 * ==========================================================================
 */
import type {
  PuertoSitio,
  ResultadoEscaneo,
  ClasificacionCarpeta,
} from "../../core/puertos/sitio";

declare const ScraperSitesHistologia: {
  escanearListado: (opciones?: unknown) => Promise<ResultadoEscaneo>;
  completarEscaneo: (resultado: ResultadoEscaneo, signal?: AbortSignal) => Promise<ResultadoEscaneo>;
};
declare const DescargarAdjuntoSitesHistologia: {
  resolver(
    idArchivo: string,
    signal?: AbortSignal,
    credenciales?: Record<string, string>
  ): Promise<string>;
};
declare const ParserTitulosSitesHistologia: {
  clasificarCarpeta(crudo: string, materiaBase?: string): ClasificacionCarpeta;
};

const SitioSitesHistologia: PuertoSitio = {
  id: "sites-histologia",
  nombre: "Histología UNLP",
  color: "#8e24aa",

  urlSondeoInternet: "https://sites.google.com/favicon.ico",

  esPaginaDelSitio(url) {
    if (typeof url !== "string") return false;
    return /^https:\/\/sites\.google\.com\/view\/catedrahistologia(?:\/.*)?$/.test(url);
  },

  claveDeListado(url) {
    if (typeof url !== "string") return undefined;
    return this.esPaginaDelSitio(url) ? "microfotografias" : undefined;
  },

  get patronPestañas() {
    return "https://sites.google.com/view/catedrahistologia*";
  },

  get urlListado() {
    return "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias";
  },

  instruccionEscaneo:
    "Abrí cualquier página de la cátedra de Histología y presioná Escanear para catalogar las microfotografías: cada corte se baja como imagen y ficha, con el enlace al microscopio virtual.",

  topeEscaneoMs: 60000,

  credencialesAdjunto: "include",

  destinoPorIndice: true,

  resolverManifiesto(_urlClase, _signal, _credenciales) {
    const error: Error & { tipoPortal?: string } = new Error(
      "[sites-histologia] este portal no tiene videos HLS"
    );
    error.tipoPortal = "rechazo";
    return Promise.reject(error);
  },

  resolverAdjunto(idArchivo, signal, credenciales) {
    return DescargarAdjuntoSitesHistologia.resolver(idArchivo, signal, credenciales);
  },

  get escanearListado(): () => Promise<ResultadoEscaneo> {
    return ScraperSitesHistologia.escanearListado;
  },

  completarEscaneo(resultado, signal) {
    return ScraperSitesHistologia.completarEscaneo(resultado, signal);
  },

  parsearTitulo: (crudo) => crudo,

  clasificarCarpeta: (crudo, materiaBase) =>
    ParserTitulosSitesHistologia.clasificarCarpeta(crudo, materiaBase),

  faceta: {
    id: "ninguna",
    etiqueta: "Sin clasificación",
    icono: "📚",

    valorComun: "COMUN",
    valorTodas: "TODAS",

    leer: () => "COMUN",
    leerDeCola: () => "COMUN",

    etiquetar: () => "Todas las clases",
    etiquetarCorto: () => "Todas",

    ordenar: () => 0,

    modal: {
      titulo: "(faceta inerte: este modal no se muestra)",
      descripcion:
        "Este portal no tiene eje de clasificación. El descriptor existe porque PuertoSitio lo exige; la UI nunca lo muestra.",
    },
  },
};

(globalThis as Record<string, unknown>).SitioSitesHistologia = SitioSitesHistologia;
export { SitioSitesHistologia };
export default SitioSitesHistologia;
