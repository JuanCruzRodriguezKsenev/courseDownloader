/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: NÚCLEO PURO DE LA FICHA (V1.1.0)
 * ==========================================================================
 * CHANGELOG v1.1.0:
 * - [HISTOLOGÍA UNLP] Plan 43: una ficha por SECCIÓN, no por corte. Entran `titulosConSufijo`
 *   (RN-10), `armarIdSeccion`/`leerIdSeccion` y `armarSeccionMd`; salen `armarFichaMd`,
 *   `armarIdFicha` y `leerIdFicha`.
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

/**
 * Títulos repetidos dentro de una sección (RN-10): el primero queda igual y los siguientes
 * iguales llevan ` 2`, ` 3`… Compara sin distinguir mayúsculas. Un título con sufijo que ya
 * existe en la lista no se pisa: se sigue contando hasta hallar uno libre.
 */
export function titulosConSufijo(titulos) {
  const clave = (t) => String(t).toLocaleLowerCase("es");
  const usados = new Set(titulos.map(clave));
  const cuenta = new Map();
  const vistos = new Set();
  return titulos.map((t) => {
    const k = clave(t);
    if (!vistos.has(k)) {
      vistos.add(k);
      return t;
    }
    let n = cuenta.get(k) ?? 1;
    let candidato;
    do {
      n += 1;
      candidato = `${t} ${n}`;
    } while (usados.has(clave(candidato)));
    cuenta.set(k, n);
    usados.add(clave(candidato));
    return candidato;
  });
}

/**
 * Ficha de una sección: un `.md` con un bloque `##` por corte. Un campo vacío omite su línea
 * (RN-7, RN-13); sin `enlace` el bloque sale con título e imagen.
 */
export function armarSeccionMd({ seccion, cortes, fecha }) {
  const lineas = ["---", "tipo: acceso", `revisado: ${fecha}`, "proyecto: Histología", "---", "", `# ${seccion}`];
  for (const c of cortes) {
    lineas.push("", `## ${c.titulo}`, "");
    if (c.tejido) lineas.push(`- **Tejido:** ${c.tejido}`);
    if (c.tincion) lineas.push(`- **Tinción:** ${c.tincion}`);
    if (c.enlace) lineas.push(`- **Alta definición:** ${c.enlace}`);
    if (lineas[lineas.length - 1] !== "") lineas.push("");
    lineas.push(`![[${c.titulo}.png]]`);
    if (c.descripcion) lineas.push("", c.descripcion);
  }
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
 * idArchivo de la ficha de sección: `seccion:<sección>:<n1>:<título1>[:<n2>:<título2>…]`, cada
 * campo con `encodeURIComponent` (los `:` quedan escapados). `nK` es la posición global del corte
 * (la de `foto:<nK>`) y `títuloK` el título final. El enlace y los datos se releen al bajar.
 */
export function armarIdSeccion({ seccion, cortes }) {
  return ["seccion", seccion, ...cortes.flatMap((c) => [String(c.n), c.titulo])]
    .map((c, i) => (i === 0 ? c : encodeURIComponent(c)))
    .join(":");
}

export function leerIdSeccion(idArchivo) {
  const partes = String(idArchivo ?? "").split(":");
  if (partes[0] !== "seccion" || partes.length < 4 || partes.length % 2 !== 0) return null;
  try {
    const [, seccion, ...resto] = partes.map((p, i) => (i === 0 ? p : decodeURIComponent(p)));
    const cortes = [];
    for (let i = 0; i < resto.length; i += 2) {
      const n = Number(resto[i]);
      if (!Number.isInteger(n) || n < 1 || !resto[i + 1]) return null;
      cortes.push({ n, titulo: resto[i + 1] });
    }
    return { seccion, cortes };
  } catch {
    return null;
  }
}
