/**
 * ADAPTADOR DE SITIO — HISTOLOGÍA UNLP: NÚCLEO PURO DE LA FICHA (V1.2.0)
 * ==========================================================================
 * CHANGELOG v1.2.0:
 * - [HISTOLOGÍA UNLP] Plan 44: la descripción es el panel completo (RN-6): `panelAMarkdown` conserva
 *   listas anidadas y subtítulos, y `extraerDatosSlideview` ya no corta en el primer `<ul`. Entidades
 *   nuevas (`&micro;`, `&copy;`…). Entran `nombreSeguro` (nombres literales del sitio, mismo conjunto de
 *   caracteres que `sanitizarNombreArchivo` del backend), `carpetaDeSeccion` y las constantes de carpeta.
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

const ENTIDADES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  micro: "µ", copy: "©", deg: "°", times: "×", ndash: "–", mdash: "—", plusmn: "±", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

export const CARPETA_MICROFOTOGRAFIAS = "Microfotografías";
export const SUBCARPETA_IMAGENES = "imágenes";

/**
 * Nombre apto para disco, sin sorpresas en el backend: lo que `sanitizarNombreArchivo`
 * (`backend/utils.js`) dejaría pasar, y el resto se vuelve espacio (colapsado y recortado).
 * El conjunto de caracteres tiene que ser EXACTAMENTE el de ese archivo.
 */
export function nombreSeguro(t) {
  return String(t ?? "")
    .replace(/[^a-zA-Z0-9 _\-().áéíóúÁÉÍÓÚñÑ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Carpeta de una sección, relativa a la materia: `Microfotografías/01 Tejido epitelial`. */
export function carpetaDeSeccion(n, seccion) {
  return `${CARPETA_MICROFOTOGRAFIAS}/${String(n).padStart(2, "0")} ${seccion}`;
}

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
 * Panel descriptivo del visor (HTML) → Markdown, sin DOM (corre en el service worker). Tokeniza las
 * etiquetas en orden y lleva una pila de listas: `<p>` es un párrafo, `<h3>/<h4>` una línea en negrita
 * sin el `:` final, y cada `<li>` una línea `- ` con un tabulador por nivel de anidación. Todo lo demás
 * (`button`, `a`, `span`) se quita sin agregar espacios. NFR-3: sale texto plano, nunca HTML.
 */
export function panelAMarkdown(html) {
  const bloques = [];
  const listas = []; // { ordenada }
  let lineasLista = [];
  let buf = "";
  let titulo = false;

  const limpio = () => buf.replace(/\s+/g, " ").trim();
  const vaciarItem = () => {
    const t = limpio();
    buf = "";
    if (!t || listas.length === 0) return;
    const marca = listas[listas.length - 1].ordenada ? "1. " : "- ";
    lineasLista.push(`${"\t".repeat(listas.length - 1)}${marca}${t}`);
  };
  const vaciarBloque = () => {
    const t = limpio();
    buf = "";
    if (!t) return;
    bloques.push(titulo ? `**${t.replace(/:\s*(\*\*)?$/, "$1")}**` : t);
  };

  const partes = String(html ?? "").split(/(<[^>]*>)/);
  for (const parte of partes) {
    const et = /^<(\/?)([a-z0-9]+)/i.exec(parte);
    if (!et) {
      if (!parte.startsWith("<")) buf += decodificarEntidades(parte);
      continue;
    }
    const cierre = et[1] === "/";
    const nombre = et[2].toLowerCase();
    if (nombre === "p" || nombre === "h3" || nombre === "h4") {
      if (listas.length === 0) {
        vaciarBloque();
        titulo = !cierre && nombre !== "p";
      }
    } else if (nombre === "ul" || nombre === "ol") {
      if (!cierre) {
        if (listas.length === 0) vaciarBloque();
        else vaciarItem();
        listas.push({ ordenada: nombre === "ol" });
      } else {
        vaciarItem();
        listas.pop();
        if (listas.length === 0 && lineasLista.length > 0) {
          bloques.push(lineasLista.join("\n"));
          lineasLista = [];
        }
      }
    } else if (nombre === "li") {
      vaciarItem();
    } else if (nombre === "strong" || nombre === "b") {
      buf += "**";
    } else if (nombre === "em" || nombre === "i") {
      buf += "*";
    } else if (nombre === "br") {
      buf += " ";
    }
  }
  vaciarBloque();
  return bloques.join("\n\n");
}

/**
 * Datos del corte desde el HTML de su página `slideview`: nombre, tejido, tinción y la
 * descripción (el panel `page-1` del visor, completo, vía `panelAMarkdown`). Cada campo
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
  const pagina = /<div id="page-1"[^>]*>([\s\S]*?)(?=<div id="page-2"|<footer|$)/i.exec(h);
  if (pagina) {
    const panel = pagina[1]
      .replace(/<div class="TCB-carousel-show(?:Single|Multi)Page">[\s\S]*?<\/div>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<input[^>]*>/gi, "")
      .replace(/<h2[^>]*>[\s\S]*?<\/h2>/i, "");
    descripcion = panelAMarkdown(panel);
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
