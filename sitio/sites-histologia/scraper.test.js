// @vitest-environment jsdom
/**
 * Tests del scraper de Histología UNLP (Capa 2): escanearListado en la pestaña.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ScraperSitesHistologia, { escanearListado } from "./scraper.js";
import { leerIdFicha } from "./fichaMd.js";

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

  it("10 cortes con enlace → 20 ítems (par .png/.md); no aparecen el banner ni el logo (RN-3, AC-1)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    expect(r.materia).toBe("Histología");
    expect(r.aviso).toBeUndefined();
    expect(r.enlaces).toHaveLength(20);
    expect(r.enlaces.filter((e) => e.texto.endsWith(".png"))).toHaveLength(10);
    expect(r.enlaces.filter((e) => e.texto.endsWith(".md"))).toHaveLength(10);
    // ni banner ni logo: todo ítem tiene su sección y un enlace externo
    for (const e of r.enlaces) {
      expect(e.href).toMatch(/^https?:\/\/(?!sites\.google\.com)/);
      expect(e.tema).toBeTruthy();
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
    // el orden es el de la página: foto:1 y ficha:1 son el primer corte
    expect(r.enlaces[0].idArchivo).toBe("foto:1");
    expect(leerIdFicha(r.enlaces[1].idArchivo).n).toBe(1);
  });

  it("slideview: título del tramo de la URL, enlace tal cual con x,y,z (AC-2, AC-3, RN-5)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const [foto, ficha] = r.enlaces;
    expect(foto.texto).toBe("MH 109 Esophagus.png");
    expect(ficha.texto).toBe("MH 109 Esophagus.md");
    expect(ficha.href).toBe("https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html");

    const conZona = r.enlaces.find((e) => e.texto === "MH 016x Small Intestine.md");
    expect(conZona.href).toBe(
      "https://histologyguide.com/slideview/MH-016x-small-intestine/04-slide-1.html?x=20504&y=12614&z=25.000"
    );
    const f = leerIdFicha(conZona.idArchivo);
    expect(f.enlace).toBe(conZona.href);
    expect(f.urlDatos).toBe("https://histologyguide.com/slideview/MH-016x-small-intestine/04-slide-1.html");
  });

  it("gallery/galleryview: título provisional «<Sección> <posición>» y sin página de datos todavía (RN-5)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const gal = r.enlaces.find((e) => e.texto.endsWith(".md") && e.href.includes("/gallery/03-connective-tissue"));
    expect(gal.texto).toBe("Tejido conectivo especializados 4.md");
    expect(leerIdFicha(gal.idArchivo).urlDatos).toBe("");
    const gv = r.enlaces.find((e) => e.texto.endsWith(".md") && e.href.includes("/galleryview/09-cardiovascular-system.html?page=4"));
    expect(gv.texto).toBe("Sistema cardiovascular 7.md");
  });

  it("UdelaR e histomap: se emiten igual, con el nombre del archivo y sin datos (RN-7, AC-10)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const udelar = r.enlaces.find((e) => e.texto.endsWith(".md") && e.href.includes("microscopiovirtual.fmed.edu.uy"));
    expect(udelar.texto).toBe("cerebrocoronal_nissl.md");
    expect(leerIdFicha(udelar.idArchivo).urlDatos).toBe("");
    const histomap = r.enlaces.find((e) => e.texto.endsWith(".md") && e.href.includes("histomap.ar"));
    expect(histomap.texto).toBe("Cerebelo_HE.md");
    expect(histomap.href).toBe("http://www.histomap.ar/histoteca/Cerebelo_HE.htm?x=13334&y=7014&z=7");
  });

  it("títulos repetidos en secciones distintas se mantienen: los resuelve _N (AC-8)", async () => {
    conPagina(microHtml);
    const r = await escanearListado();
    const rep = r.enlaces.filter((e) => e.texto === "MH 109 Esophagus.png");
    expect(rep).toHaveLength(2);
    expect(new Set(rep.map((e) => e.modulo)).size).toBe(2);
    // y por el `texto` con extensión la imagen y la ficha no comparten identidad (ADR-0014)
    expect(r.enlaces.filter((e) => e.texto === "MH 109 Esophagus.md")).toHaveLength(2);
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
