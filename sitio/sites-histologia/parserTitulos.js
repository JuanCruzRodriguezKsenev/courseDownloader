/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: PARSER DE TÍTULOS (V1.0.0)
 * ==========================================================================
 * CHANGELOG v1.0.0:
 * - [HISTOLOGÍA UNLP] Nace con el portal (plan 41). Sin lógica de cátedras: la carpeta de un
 *   ítem es su sección (RN-9). Con `destinoPorIndice` la ubicación final la decide la
 *   asociación del curso en el editor; esto sólo da la carpeta de respaldo.
 * ==========================================================================
 */

function sanearCarpeta(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const ParserTitulosSitesHistologia = {
  clasificarCarpeta(_crudo, materiaBase) {
    // `materiaBase` llega como el módulo del ítem: «Histología › <sección>».
    const partes = String(materiaBase || "").split(" › ");
    const seccion = (partes[1] || partes[0] || "").trim() || "Histología";
    const carpeta =
      typeof globalThis.Utils !== "undefined" && typeof globalThis.Utils.sanearNombreCarpeta === "function"
        ? globalThis.Utils.sanearNombreCarpeta(seccion)
        : sanearCarpeta(seccion);

    return {
      catedra: "COMUN",
      carpeta: carpeta || "histologia",
    };
  },
};

globalThis.ParserTitulosSitesHistologia = ParserTitulosSitesHistologia;
export { ParserTitulosSitesHistologia };
export default ParserTitulosSitesHistologia;
