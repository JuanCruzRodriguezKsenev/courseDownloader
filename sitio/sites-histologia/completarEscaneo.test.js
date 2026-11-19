/**
 * Tests de completarEscaneo (segunda etapa, en el popup): corrige los títulos provisionales.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { completarEscaneo } from "./scraper.js";
import { armarIdFicha, leerIdFicha } from "./fichaMd.js";

const fx = (n) => fs.readFileSync(path.join(__dirname, "__fixtures__", n), "utf-8");

function par(n, titulo, seccion, enlace) {
  const comun = { href: enlace, modulo: `Histología › ${seccion}`, tema: seccion, cursoId: "microfotografias", cursoNombre: "Histología", tipo: "adjunto" };
  return [
    { ...comun, texto: `${titulo}.png`, idArchivo: `foto:${n}` },
    { ...comun, texto: `${titulo}.md`, idArchivo: armarIdFicha({ n, enlace, titulo, seccion, urlDatos: "" }) },
  ];
}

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

  it("galleryview: el título real es el de la posición `page` (1-based) y se corrige imagen y ficha (RN-5)", async () => {
    mockPaginas();
    const enlaces = [...par(1, "Tejido X 1", "Tejido X", `${GV}?page=13&x=30130&y=33370&z=0.858`)];
    const r = { materia: "Histología", enlaces };
    const salida = await completarEscaneo(r);
    expect(salida).toBe(r);
    expect(enlaces[0].texto).toBe("MH 165 Uterus.png");
    expect(enlaces[1].texto).toBe("MH 165 Uterus.md");
    const f = leerIdFicha(enlaces[1].idArchivo);
    expect(f.titulo).toBe("MH 165 Uterus");
    expect(f.urlDatos).toBe("https://histologyguide.com/slideview/MH-165-uterus/18-slide-1.html");
    // el enlace de la cátedra queda tal cual (AC-3)
    expect(f.enlace).toBe(`${GV}?page=13&x=30130&y=33370&z=0.858`);
    expect(enlaces[0].idArchivo).toBe("foto:1");
  });

  it("gallery sin `page`: el primer corte del capítulo", async () => {
    mockPaginas();
    const enlaces = [...par(2, "Sec 2", "Sec", `${G}?p=42997&q=25438`)];
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces[1].texto).toBe("MH 091 Thick Skin.md");
  });

  it("pide cada página de capítulo UNA vez aunque haya varios cortes en ella", async () => {
    mockPaginas();
    const enlaces = [
      ...par(1, "a", "S", `${GV}?page=4`),
      ...par(2, "b", "S", `${GV}?page=11`),
      ...par(3, "c", "S", `${GV}?page=13`),
    ];
    await completarEscaneo({ materia: "H", enlaces });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(enlaces.filter((e) => e.texto.endsWith(".png")).map((e) => e.texto)).toEqual([
      "MH 162 Ovary.png",
      "MHS 223 Uterus.png",
      "MH 165 Uterus.png",
    ]);
  });

  it("no toca slideview ni enlaces ajenos, y no pide nada si no hay galerías (RN-7, AC-10)", async () => {
    mockPaginas();
    const enlaces = [
      ...par(1, "MH 109 Esophagus", "S", "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html"),
      ...par(2, "cerebrocoronal_nissl", "S", "https://microscopiovirtual.fmed.edu.uy/microscopio/cerebrocoronal_nissl.htm"),
    ];
    const copia = JSON.parse(JSON.stringify(enlaces));
    await completarEscaneo({ materia: "H", enlaces });
    expect(enlaces).toEqual(copia);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("si el destino falla, queda el título provisional y no rechaza (RN-13, AC-8)", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("histologyguide caído"));
    const enlaces = [...par(1, "Sec 1", "Sec", `${GV}?page=4`)];
    await expect(completarEscaneo({ materia: "H", enlaces })).resolves.toBeDefined();
    expect(enlaces[0].texto).toBe("Sec 1.png");
    expect(enlaces[1].texto).toBe("Sec 1.md");
  });

  it("una respuesta no OK o sin arreglo de cortes deja el provisional", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({ ok: false, text: () => Promise.resolve("") });
    const enlaces = [...par(1, "Sec 1", "Sec", `${GV}?page=4`)];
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
    for (let i = 1; i <= 15; i++) enlaces.push(...par(i, `S ${i}`, "S", `https://histologyguide.com/galleryview/cap-${i}.html?page=1`));
    await completarEscaneo({ materia: "H", enlaces });
    expect(globalThis.fetch).toHaveBeenCalledTimes(15);
    expect(maximo).toBe(6);
  });

  it("el AbortSignal corta: lo no resuelto queda provisional y no rechaza", async () => {
    const ctl = new AbortController();
    globalThis.fetch = vi.fn().mockImplementation((_u, { signal }) => new Promise((_res, rej) => signal.addEventListener("abort", () => rej(new Error("abortado")))));
    const enlaces = [...par(1, "Sec 1", "Sec", `${GV}?page=4`)];
    const p = completarEscaneo({ materia: "H", enlaces }, ctl.signal);
    ctl.abort();
    await expect(p).resolves.toBeDefined();
    expect(enlaces[0].texto).toBe("Sec 1.png");
  });
});
