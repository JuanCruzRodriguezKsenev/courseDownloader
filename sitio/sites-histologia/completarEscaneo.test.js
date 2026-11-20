/**
 * Tests de completarEscaneo (segunda etapa, en el popup): corrige los títulos provisionales.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { completarEscaneo } from "./scraper.js";
import { armarIdSeccion, leerIdSeccion } from "./fichaMd.js";

const fx = (n) => fs.readFileSync(path.join(__dirname, "__fixtures__", n), "utf-8");

// Fotos de una sección (cada una `[n, título, enlace]`) y la ficha de esa sección.
function seccion(nombre, cortes) {
  const comun = { modulo: `Histología › ${nombre}`, tema: nombre, cursoId: "microfotografias", cursoNombre: "Histología", tipo: "adjunto" };
  const fotos = cortes.map(([n, titulo, enlace]) => ({ ...comun, href: enlace, texto: `${titulo}.png`, idArchivo: `foto:${n}` }));
  const ficha = {
    ...comun,
    href: "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias",
    texto: `${nombre}.md`,
    idArchivo: armarIdSeccion({ seccion: nombre, cortes: cortes.map(([n, titulo]) => ({ n, titulo })) }),
  };
  return [...fotos, ficha];
}
const titulosDeFicha = (ficha) => leerIdSeccion(ficha.idArchivo).cortes.map((c) => c.titulo);

const GV = "https://histologyguide.com/galleryview/18-female-reproductive-system.html";
const G = "https://histologyguide.com/gallery/11-skin.html";

describe("completarEscaneo", () => {
  let fetchOriginal;
  beforeEach(() => {
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    vi.restoreAllMocks();
  });

  const paginas = { [GV]: fx("galleryview.html"), [G]: fx("gallery.html") };
  const mockPaginas = () => {
    globalThis.fetch = vi.fn().mockImplementation((url) =>
      paginas[url] ? Promise.resolve({ ok: true, text: () => Promise.resolve(paginas[url]) }) : Promise.reject(new Error("fuera de fixture"))
    );
  };

  it("galleryview: el título real es el de la posición `page` (1-based) y se corrige imagen y id de la ficha (RN-5)", async () => {
    mockPaginas();
    const enlaces = seccion("Tejido X", [[1, "Tejido X 1", `${GV}?page=13&x=30130&y=33370&z=0.858`]]);
    const r = { materia: "Histología", enlaces };
    const salida = await completarEscaneo(r);
    expect(salida).toBe(r);
    expect(enlaces[0].texto).toBe("MH 165 Uterus.png");
    expect(enlaces[0].idArchivo).toBe("foto:1");
    expect(enlaces[1].texto).toBe("Tejido X.md");
    expect(titulosDeFicha(enlaces[1])).toEqual(["MH 165 Uterus"]);
    // el enlace de la cátedra no se toca (AC-3)
    expect(enlaces[0].href).toBe(`${GV}?page=13&x=30130&y=33370&z=0.858`);
  });

  it("gallery sin `page`: el primer corte del capítulo", async () => {
    mockPaginas();
    const enlaces = seccion("Sec", [[2, "Sec 2", `${G}?p=42997&q=25438`]]);
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[0].texto).toBe("MH 091 Thick Skin.png");
  });

  it("pide cada página de capítulo UNA vez aunque haya varios cortes en ella", async () => {
    mockPaginas();
    const enlaces = seccion("S", [
      [1, "a", `${GV}?page=4`],
      [2, "b", `${GV}?page=11`],
      [3, "c", `${GV}?page=13`],
    ]);
    await completarEscaneo({ materia: "H", enlaces });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(enlaces.filter((e) => e.texto.endsWith(".png")).map((e) => e.texto)).toEqual([
      "MH 162 Ovary.png",
      "MHS 223 Uterus.png",
      "MH 165 Uterus.png",
    ]);
    expect(titulosDeFicha(enlaces[3])).toEqual(["MH 162 Ovary", "MHS 223 Uterus", "MH 165 Uterus"]);
  });

  it("RN-10: dos fotos de la misma sección con el mismo título → ` 2` en el .png y en el id", async () => {
    mockPaginas();
    const enlaces = seccion("S", [
      [1, "MH 165 Uterus", `${GV}?page=13`],
      [2, "x", `${GV}?page=13&x=1`],
    ]);
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[0].texto).toBe("MH 165 Uterus.png");
    expect(enlaces[1].texto).toBe("MH 165 Uterus 2.png");
    expect(titulosDeFicha(enlaces[2])).toEqual(["MH 165 Uterus", "MH 165 Uterus 2"]);
    expect(leerIdSeccion(enlaces[2].idArchivo).cortes.map((c) => c.n)).toEqual([1, 2]);
  });

  it("RN-10 global: el mismo título en otra sección lleva ` 2`, en la carpeta de SU sección (AC-8)", async () => {
    globalThis.fetch = vi.fn();
    const enlaces = [
      ...seccion("A", [[1, "MH 1", "https://microscopiovirtual.fmed.edu.uy/a.htm"]]),
      ...seccion("B", [[2, "MH 1", "https://microscopiovirtual.fmed.edu.uy/b.htm"]]),
    ];
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[0].texto).toBe("MH 1.png");
    expect(enlaces[0].destinoSugerido).toBe("Microfotografías/01 A/imágenes/MH 1.png");
    expect(enlaces[2].texto).toBe("MH 1 2.png");
    expect(enlaces[2].destinoSugerido).toBe("Microfotografías/02 B/imágenes/MH 1 2.png");
    expect(titulosDeFicha(enlaces[3])).toEqual(["MH 1 2"]);
  });

  it("slideview: el título sale del <h1> de la página (RN-5, AC-13)", async () => {
    const u = "https://histologyguide.com/slideview/MH-111a-cardioesophageal-junction/04-slide-1.html";
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("<html><h1>MH 111a Gastroesophageal Junction</h1></html>"),
    });
    const enlaces = seccion("Sec", [[1, "MH 111a Cardioesophageal Junction", `${u}?x=1`]]);
    await completarEscaneo({ materia: "H", enlaces });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch.mock.calls[0][0]).toBe(u);
    expect(enlaces[0].texto).toBe("MH 111a Gastroesophageal Junction.png");
    expect(enlaces[0].destinoSugerido).toBe("Microfotografías/01 Sec/imágenes/MH 111a Gastroesophageal Junction.png");
    expect(titulosDeFicha(enlaces[1])).toEqual(["MH 111a Gastroesophageal Junction"]);
  });

  it("tres secciones: carpetas 01, 02, 03 en el orden de las fichas y ficha con su ruta", async () => {
    globalThis.fetch = vi.fn();
    const ext = (n) => `https://microscopiovirtual.fmed.edu.uy/${n}.htm`;
    const enlaces = [
      ...seccion("Uno", [[1, "a", ext("a")]]),
      ...seccion("Dos", [[2, "b", ext("b")]]),
      ...seccion("Tres", [[3, "c", ext("c")]]),
    ];
    await completarEscaneo({ materia: "H", enlaces });
    const fichas = enlaces.filter((e) => e.idArchivo.startsWith("seccion:"));
    expect(fichas.map((f) => f.destinoSugerido)).toEqual([
      "Microfotografías/01 Uno/Uno.md",
      "Microfotografías/02 Dos/Dos.md",
      "Microfotografías/03 Tres/Tres.md",
    ]);
    expect(fichas.map((f) => f.texto)).toEqual(["Uno.md", "Dos.md", "Tres.md"]);
  });

  it("si el destino falla, queda el provisional y el sufijo se aplica igual (RN-13, AC-8)", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("histologyguide caído"));
    const enlaces = seccion("Sec", [
      [1, "Sec 1", `${GV}?page=4`],
      [2, "Sec 1", `${GV}?page=5`],
    ]);
    await expect(completarEscaneo({ materia: "H", enlaces })).resolves.toBeDefined();
    expect(enlaces[0].texto).toBe("Sec 1.png");
    expect(enlaces[1].texto).toBe("Sec 1 2.png");
    expect(titulosDeFicha(enlaces[2])).toEqual(["Sec 1", "Sec 1 2"]);
    expect(enlaces[0].destinoSugerido).toBe("Microfotografías/01 Sec/imágenes/Sec 1.png");
    expect(enlaces[2].destinoSugerido).toBe("Microfotografías/01 Sec/Sec.md");
  });

  it("una respuesta no OK o sin arreglo de cortes deja el provisional", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({ ok: false, text: () => Promise.resolve("") });
    const enlaces = seccion("Sec", [[1, "Sec 1", `${GV}?page=4`]]);
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[0].texto).toBe("Sec 1.png");
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve("<html></html>") });
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[0].texto).toBe("Sec 1.png");
  });

  it("tolera un resultado sin enlaces", async () => {
    await expect(completarEscaneo({ materia: "H", enlaces: [] })).resolves.toEqual({ materia: "H", enlaces: [] });
    await expect(completarEscaneo(undefined)).resolves.toBeUndefined();
  });

  it("máximo 6 pedidos en paralelo (RN-15)", async () => {
    let activos = 0;
    let maximo = 0;
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      activos += 1;
      maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 5));
      activos -= 1;
      return { ok: true, text: () => Promise.resolve(paginas[GV]) };
    });
    const enlaces = [];
    for (let i = 1; i <= 15; i++) enlaces.push(...seccion(`S${i}`, [[i, `S ${i}`, `https://histologyguide.com/galleryview/cap-${i}.html?page=1`]]));
    await completarEscaneo({ materia: "H", enlaces });
    expect(globalThis.fetch).toHaveBeenCalledTimes(15);
    expect(maximo).toBe(6);
  });

  it("el AbortSignal corta: lo no resuelto queda provisional y no rechaza", async () => {
    const ctl = new AbortController();
    globalThis.fetch = vi.fn().mockImplementation((_u, { signal }) => new Promise((_res, rej) => signal.addEventListener("abort", () => rej(new Error("abortado")))));
    const enlaces = seccion("Sec", [[1, "Sec 1", `${GV}?page=4`]]);
    const p = completarEscaneo({ materia: "H", enlaces }, ctl.signal);
    ctl.abort();
    await expect(p).resolves.toBeDefined();
    expect(enlaces[0].texto).toBe("Sec 1.png");
    expect(enlaces[0].destinoSugerido).toBe("Microfotografías/01 Sec/imágenes/Sec 1.png");
    expect(enlaces[1].destinoSugerido).toBe("Microfotografías/01 Sec/Sec.md");
  });
});
