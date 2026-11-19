/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: NÚCLEO PURO DE LA FICHA (V1.0.0)
 * ==========================================================================
 * CHANGELOG v1.0.0:
 * - [HISTOLOGÍA UNLP] Nace con el portal (plan 41). Funciones puras, sin red y sin DOM: las
 *   comparten `descargarAdjunto.js` (service worker, que no tiene DOMParser) y `scraper.js`
 *   (`completarEscaneo`, en el popup). Por eso el HTML de histologyguide.com se lee con
 *   regex y no con un parser: tiene que andar en el SW.
 * ==========================================================================
 *
 * NFR-3: el texto de los sitios externos entra al `.md` como texto plano. Acá se le sacan las
 * etiquetas y se decodifican las entidades; nada de lo que sale se interpola en un `.innerHTML`.
 */

export const FUENTE_FICHA =
  "Cátedra de Histología, UNLP; Histology Guide (Brelje y Sorenson); uso personal.";

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodificarEntidades(texto) {
  return String(texto ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, ent) => {
    if (ent[0] === "#") {
      const cod = ent[1].toLowerCase() === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(cod) && cod > 0 && cod < 0x110000 ? String.fromCodePoint(cod) : todo;
    }
    const sustituto = ENTIDADES[ent.toLowerCase()];
    return sustituto === undefined ? todo : sustituto;
  });
}

/** HTML → texto plano en una línea (`<br>` y espacios múltiples colapsan a un espacio). */
export function textoPlano(html) {
  return decodificarEntidades(
    String(html ?? "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
  )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Datos del corte desde el HTML de su página `slideview`: nombre, tejido, tinción y la
 * descripción (el `<h2>` y los `<p>` del visor, hasta la lista de estructuras). Cada campo
 * que no se encuentra queda en "" (RN-7: la ficha se escribe igual).
 */
export function extraerDatosSlideview(html) {
  const h = String(html ?? "");
  const celda = (etiqueta) => {
    const m = new RegExp(
      `<div class="tcb-rightPanelCol1">\\s*${etiqueta}\\s*</div>\\s*<div class="tcb-rightPanelCol2">([\\s\\S]*?)</div>`,
      "i"
    ).exec(h);
    return m ? textoPlano(m[1]) : "";
  };
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(h);

  let descripcion = "";
  const pagina = /<div id="page-1"[^>]*>([\s\S]*?)(?=<ul[\s>]|<div id="page-2"|$)/i.exec(h);
  if (pagina) {
    const parrafos = [];
    const sinTitulo = pagina[1].replace(/<h2>[\s\S]*?<\/h2>/i, "");
    for (const m of sinTitulo.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
      const p = textoPlano(m[1]);
      if (p) parrafos.push(p);
    }
    descripcion = parrafos.join("\n\n");
  }

  return {
    titulo: h1 ? textoPlano(h1[1]) : "",
    nombre: celda("SLIDE NAME"),
    tejido: celda("TISSUE"),
    tincion: celda("STAIN"),
    descripcion,
  };
}

/**
 * Cortes de una página de capítulo (`galleryview/<cap>.html` o `gallery/<cap>.html`): el arreglo
 * `annotations` (`/slideview/<corte>/<cap>-slide-N`) y los títulos (`<p id="title-N">`), en el
 * mismo orden. La posición `page` de la URL es 1-based (el visor resta 1: `num = page - 1`).
 */
export function extraerGaleria(html) {
  const h = String(html ?? "");
  const arreglo = /var annotations = \[([\s\S]*?)\];/.exec(h);
  const anotaciones = arreglo ? [...arreglo[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  const titulos = [];
  for (const m of h.matchAll(/<p id="title-(\d+)">([\s\S]*?)<\/p>/gi)) {
    titulos[Number(m[1])] = textoPlano(m[2]);
  }
  return { anotaciones, titulos };
}

/** Posición (0-based) del corte que muestra un enlace de galería; sin `page`, el primero. */
export function indiceDeGaleria(enlace, largo) {
  let page = 1;
  try {
    const n = parseInt(new URL(enlace).searchParams.get("page") ?? "", 10);
    if (Number.isFinite(n) && n >= 1) page = n;
  } catch {
    /* enlace ilegible: el primero */
  }
  return Math.min(page, Math.max(largo, 1)) - 1;
}

/** `/slideview/<corte>/<cap>-slide-N` → URL de la página del corte. */
export function urlDeAnotacion(anotacion) {
  return `https://histologyguide.com${anotacion}.html`;
}

/** ¿El enlace es de histologyguide.com (con o sin `www.`)? */
export function esHistologyGuide(enlace) {
  try {
    return /^(www\.)?histologyguide\.com$/i.test(new URL(enlace).hostname);
  } catch {
    return false;
  }
}

export function armarFichaMd({ titulo, seccion, enlace, tejido, tincion, descripcion, fecha }) {
  const lineas = [
    "---",
    "tipo: acceso",
    `revisado: ${fecha}`,
    "proyecto: Histología",
    "---",
    "",
    `# ${titulo}`,
    "",
    `- **Sección:** ${seccion}`,
  ];
  if (tejido) lineas.push(`- **Tejido:** ${tejido}`);
  if (tincion) lineas.push(`- **Tinción:** ${tincion}`);
  lineas.push(`- **Alta definición:** ${enlace}`, "", `![[${titulo}.png]]`);
  if (descripcion) lineas.push("", descripcion);
  lineas.push("", "---", `Fuente: ${FUENTE_FICHA}`, "");
  return lineas.join("\n");
}

function bytesABase64(bytes) {
  let binario = "";
  for (let i = 0; i < bytes.byteLength; i += 8192) {
    binario += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, bytes.byteLength)));
  }
  return btoa(binario);
}

export function markdownADataUri(texto) {
  return `data:text/markdown;charset=utf-8;base64,${bytesABase64(new TextEncoder().encode(texto))}`;
}

/**
 * idArchivo de la ficha: `ficha:<n>:<enlace>:<título>:<sección>:<urlDatos>`, cada campo con
 * `encodeURIComponent` (los `:` quedan escapados). `n` es la posición del corte en la página y
 * empareja la ficha con su imagen (`foto:<n>`); `urlDatos` es la página `slideview` de donde
 * salen tejido y tinción ("" si no hay: UdelaR, histomap o un destino sin resolver).
 */
export function armarIdFicha({ n, enlace, titulo, seccion, urlDatos }) {
  return ["ficha", String(n), enlace, titulo, seccion, urlDatos || ""]
    .map((c, i) => (i === 0 ? c : encodeURIComponent(c)))
    .join(":");
}

export function leerIdFicha(idArchivo) {
  const partes = String(idArchivo ?? "").split(":");
  if (partes[0] !== "ficha" || partes.length !== 6) return null;
  try {
    const [, n, enlace, titulo, seccion, urlDatos] = partes.map((p, i) => (i < 2 ? p : decodeURIComponent(p)));
    return { n: Number(n), enlace, titulo, seccion, urlDatos };
  } catch {
    return null;
  }
}
