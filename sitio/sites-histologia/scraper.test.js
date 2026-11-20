// @vitest-environment jsdom
/**
 * Tests del scraper de Histología UNLP (Capa 2): escanearListado en la pestaña.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ScraperSitesHistologia, { escanearListado } from "./scraper.js";
import { leerIdSeccion } from "./fichaMd.js";

const fx = (n) => fs.readFileSync(path.join(__dirname, "__fixtures__", n), "utf-8");
const microHtml = fx("microfotografias.html");

describe("ScraperSitesHistologia.escanearListado", () => {
  let fetchOriginal;
  beforeEach(() => {
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    vi.restoreAllMocks();
  });

  const conPagina = (cuerpo, ok = true, status = 200) => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, status, text: () => Promise.resolve(cuerpo) });
  };

  it("expone escanearListado y completarEscaneo", () => {
    expect(typeof ScraperSitesHistologia.escanearListado).toBe("function");
    expect(typeof ScraperSitesHistologia.completarEscaneo).toBe("function");
  });

  it("siempre lee la página de microfotografías, con las cookies del navegador (RN-2)", async () => {
    conPagina(microHtml);
    await escanearListado();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias",
      { credentials: "include" }
    );
  });

  it("10 cortes y 3 secciones → 13 ítems (10 .png + 3 .md); no aparecen el banner ni el logo (RN-3, AC-1)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    expect(r.materia).toBe("Histología");
    expect(r.aviso).toBeUndefined();
    expect(r.enlaces).toHaveLength(13);
    expect(r.enlaces.filter((e) => e.texto.endsWith(".png"))).toHaveLength(10);
    expect(r.enlaces.filter((e) => e.texto.endsWith(".md"))).toHaveLength(3);
    for (const e of r.enlaces) {
      expect(e.href).toMatch(/^https?:\/\/(?!sites\.google\.com\/(?!view))/);
      expect(e.tema).toBeTruthy();
    }
  });

  it("una ficha por sección, con los `n` de sus fotos en orden, al final y en orden de aparición (RN-6)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const fichas = r.enlaces.filter((e) => e.idArchivo.startsWith("seccion:"));
    expect(fichas.map((f) => f.texto)).toEqual([
      "Tejido epitelial.md",
      "Tejido conectivo especializados.md",
      "Sistema cardiovascular.md",
    ]);
    // las fichas van después de todas las imágenes
    expect(r.enlaces.slice(10).every((e) => e.idArchivo.startsWith("seccion:"))).toBe(true);
    for (const f of fichas) {
      const { seccion, cortes } = leerIdSeccion(f.idArchivo);
      expect(seccion).toBe(f.tema);
      const fotos = r.enlaces.filter((e) => e.idArchivo.startsWith("foto:") && e.tema === f.tema);
      expect(cortes.map((c) => c.n)).toEqual(fotos.map((x) => Number(x.idArchivo.slice(5))));
      expect(cortes.map((c) => c.titulo)).toEqual(fotos.map((x) => x.texto.replace(/\.png$/, "")));
      expect(f.modulo).toBe(fotos[0].modulo);
      expect(f.href).toBe("https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias");
    }
  });

  it("3 secciones, con inicial mayúscula y el resto en minúsculas (RN-9)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    expect([...new Set(r.enlaces.map((e) => e.tema))]).toEqual([
      "Tejido epitelial",
      "Tejido conectivo especializados",
      "Sistema cardiovascular",
    ]);
    expect(r.enlaces[0].modulo).toBe("Histología › Tejido epitelial");
  });

  it("cada ítem lleva los campos del molde de Mate C y es tipo adjunto (RN-16)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    for (const e of r.enlaces) {
      expect(e.cursoId).toBe("microfotografias");
      expect(e.cursoNombre).toBe("Histología");
      expect(e.tipo).toBe("adjunto");
    }
    // el orden es el de la página: foto:1 es el primer corte
    expect(r.enlaces[0].idArchivo).toBe("foto:1");
    expect(r.enlaces[1].idArchivo).toBe("foto:2");
  });

  it("slideview: título del tramo de la URL, enlace tal cual con x,y,z (AC-2, AC-3, RN-5)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const foto = r.enlaces[0];
    expect(foto.texto).toBe("MH 109 Esophagus.png");
    expect(foto.href).toBe("https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html");

    const conZona = r.enlaces.find((e) => e.texto === "MH 016x Small Intestine.png");
    expect(conZona.href).toBe(
      "https://histologyguide.com/slideview/MH-016x-small-intestine/04-slide-1.html?x=20504&y=12614&z=25.000"
    );
  });

  it("gallery/galleryview: título provisional «<Sección> <posición>» (RN-5)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const gal = r.enlaces.find((e) => e.texto.endsWith(".png") && e.href.includes("/gallery/03-connective-tissue"));
    expect(gal.texto).toBe("Tejido conectivo especializados 4.png");
    const gv = r.enlaces.find((e) => e.texto.endsWith(".png") && e.href.includes("/galleryview/09-cardiovascular-system.html?page=4"));
    expect(gv.texto).toBe("Sistema cardiovascular 7.png");
  });

  it("UdelaR e histomap: se emiten igual, con el nombre del archivo (RN-7, AC-10)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const udelar = r.enlaces.find((e) => e.texto.endsWith(".png") && e.href.includes("microscopiovirtual.fmed.edu.uy"));
    expect(udelar.texto).toBe("cerebrocoronal_nissl.png");
    const histomap = r.enlaces.find((e) => e.texto.endsWith(".png") && e.href.includes("histomap.ar"));
    expect(histomap.texto).toBe("Cerebelo_HE.png");
    expect(histomap.href).toBe("http://www.histomap.ar/histoteca/Cerebelo_HE.htm?x=13334&y=7014&z=7");
  });

  it("títulos repetidos en secciones distintas: dos .png en módulos distintos y cada ficha los nombra (AC-8)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const rep = r.enlaces.filter((e) => e.texto === "MH 109 Esophagus.png");
    expect(rep).toHaveLength(2);
    expect(new Set(rep.map((e) => e.modulo)).size).toBe(2);
    for (const foto of rep) {
      const ficha = r.enlaces.find((e) => e.idArchivo.startsWith("seccion:") && e.tema === foto.tema);
      expect(leerIdSeccion(ficha.idArchivo).cortes.map((c) => c.titulo)).toContain("MH 109 Esophagus");
    }
  });

  it("A4: sin imágenes con enlace devuelve cero ítems y lo dice", async () => {
    conPagina("<html><body><p><span>TEJIDO EPITELIAL</span></p></body></html>");
    const r = await escanearListado();
    expect(r.enlaces).toEqual([]);
    expect(r.aviso).toMatch(/microfotograf/i);
  });

  it("si la página no se puede leer, avisa (HTTP o red)", async () => {
    conPagina("", false, 404);
    expect((await escanearListado()).aviso).toMatch(/404/);
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("sin red"));
    const r = await escanearListado();
    expect(r.enlaces).toEqual([]);
    expect(r.aviso).toMatch(/sin red/);
  });
});
