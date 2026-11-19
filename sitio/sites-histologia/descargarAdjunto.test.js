/**
 * Tests de resolución de adjuntos de Histología UNLP (Capa 2): corre en el service worker.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import DescargarAdjuntoSitesHistologia, { imagenesConEnlace } from "./descargarAdjunto.js";
import { armarIdFicha } from "./fichaMd.js";

const fx = (n) => fs.readFileSync(path.join(__dirname, "__fixtures__", n), "utf-8");
const microHtml = fx("microfotografias.html");
const URL_LISTADO = "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias";

const respuesta = (cuerpo, status = 200) => ({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(cuerpo) });
const decodificar = (uri) => Buffer.from(uri.split(",")[1], "base64").toString("utf-8");

describe("DescargarAdjuntoSitesHistologia.resolver", () => {
  let fetchOriginal;
  beforeEach(() => {
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    vi.restoreAllMocks();
  });

  describe("imagenesConEnlace", () => {
    it("10 imágenes en orden de página; ni el banner ni el logo (RN-3)", () => {
      const urls = imagenesConEnlace(microHtml);
      expect(urls).toHaveLength(10);
      expect(urls[0]).toBe("https://sites.google.com/sitesv-images-rt/PLACEHOLDER-01=w1280");
      expect(urls.some((u) => /banner|home/.test(u))).toBe(false);
    });
  });

  describe("foto:<n>", () => {
    it("vuelve a leer la página con las cookies y devuelve la URL vigente de la imagen n (RN-4, RN-12)", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta(microHtml));
      const url = await DescargarAdjuntoSitesHistologia.resolver("foto:3");
      expect(url).toBe("https://sites.google.com/sitesv-images-rt/PLACEHOLDER-03=w1280");
      expect(globalThis.fetch).toHaveBeenCalledWith(URL_LISTADO, expect.objectContaining({ credentials: "include" }));
    });

    it("AC-5: una URL vieja no importa, siempre se pide a la página al bajar", async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce(respuesta(microHtml.replaceAll("PLACEHOLDER-03", "VIEJA-03")))
        .mockResolvedValueOnce(respuesta(microHtml.replaceAll("PLACEHOLDER-03", "NUEVA-03")));
      expect(await DescargarAdjuntoSitesHistologia.resolver("foto:3")).toContain("VIEJA-03");
      expect(await DescargarAdjuntoSitesHistologia.resolver("foto:3")).toContain("NUEVA-03");
    });

    it("la imagen no está en la página: rechazo de ese ítem", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta(microHtml));
      await expect(DescargarAdjuntoSitesHistologia.resolver("foto:99")).rejects.toMatchObject({ tipoPortal: "rechazo" });
    });

    it("AC-6: la página responde 403 (sesión rota) → bloqueo: pausa la cola, no saltea", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta("", 403));
      await expect(DescargarAdjuntoSitesHistologia.resolver("foto:1")).rejects.toMatchObject({ tipoPortal: "bloqueo" });
    });

    it("otro HTTP de error es rechazo; una caída de red no tiene tipo (el daemon la clasifica)", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta("", 500));
      await expect(DescargarAdjuntoSitesHistologia.resolver("foto:1")).rejects.toMatchObject({ tipoPortal: "rechazo" });
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
      const e = await DescargarAdjuntoSitesHistologia.resolver("foto:1").catch((x) => x);
      expect(e.message).toMatch(/Failed to fetch/);
      expect(e.tipoPortal).toBeUndefined();
    });

    it("posición inválida", async () => {
      for (const id of ["foto:0", "foto:x", "foto:"]) {
        await expect(DescargarAdjuntoSitesHistologia.resolver(id)).rejects.toMatchObject({ tipoPortal: "rechazo" });
      }
    });
  });

  describe("ficha:<…>", () => {
    const enlace = "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html?x=20504&y=12614&z=25.000";
    const idCompleto = armarIdFicha({
      n: 1,
      enlace,
      titulo: "MH 109 Esophagus",
      seccion: "Tejido epitelial",
      urlDatos: "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html",
    });

    it("AC-2/AC-3: el .md lleva tejido, tinción, descripción, enlace con x,y,z, la imagen incrustada y la fuente", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta(fx("slideview.html")));
      const uri = await DescargarAdjuntoSitesHistologia.resolver(idCompleto);
      expect(uri.startsWith("data:text/markdown;charset=utf-8;base64,")).toBe(true);
      const md = decodificar(uri);
      expect(md).toMatch(/^---\ntipo: acceso\nrevisado: \d{4}-\d{2}-\d{2}\nproyecto: Histología\n---\n\n# MH 109 Esophagus\n/);
      expect(md).toContain("- **Sección:** Tejido epitelial");
      expect(md).toContain("- **Tejido:** Esophagus (human)");
      expect(md).toContain("- **Tinción:** Hematoxylin & Eosin");
      expect(md).toContain(`- **Alta definición:** ${enlace}`);
      expect(md).toContain("![[MH 109 Esophagus.png]]");
      expect(md).toContain("The esophagus is a muscular tube");
      expect(md).toContain("Fuente: Cátedra de Histología, UNLP; Histology Guide (Brelje y Sorenson); uso personal.");
      expect(globalThis.fetch.mock.calls[0][0]).toBe("https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html");
    });

    it("AC-4: histologyguide.com no responde → se escribe igual con título y enlace, sin lanzar", async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(idCompleto));
      expect(md).toContain("# MH 109 Esophagus");
      expect(md).toContain(`- **Alta definición:** ${enlace}`);
      expect(md).not.toContain("Tejido:");
      expect(md).not.toContain("Tinción:");
    });

    it("histologyguide.com responde con error HTTP → igual, sin datos", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta("", 503));
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(idCompleto));
      expect(md).toContain("![[MH 109 Esophagus.png]]");
      expect(md).not.toContain("Tejido:");
    });

    it("AC-10: un host ajeno no se consulta nunca (sin permiso, RN-14)", async () => {
      globalThis.fetch = vi.fn();
      const id = armarIdFicha({
        n: 4,
        enlace: "https://microscopiovirtual.fmed.edu.uy/microscopio/cerebrocoronal_nissl.htm?x=9996&y=9315&z=11",
        titulo: "cerebrocoronal_nissl",
        seccion: "Tejido conectivo especializados",
        urlDatos: "https://microscopiovirtual.fmed.edu.uy/otra",
      });
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id));
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(md).toContain("# cerebrocoronal_nissl");
      expect(md).toContain("x=9996&y=9315&z=11");
      expect(md).not.toContain("Tejido:");
    });

    it("sin página de datos (galería sin resolver) no pide nada", async () => {
      globalThis.fetch = vi.fn();
      const id = armarIdFicha({ n: 2, enlace: "https://histologyguide.com/gallery/11-skin.html?p=1&q=2", titulo: "Tegumento 2", seccion: "Tegumento", urlDatos: "" });
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id));
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(md).toContain("# Tegumento 2");
    });

    it("el texto del sitio entra como texto plano: sin etiquetas (NFR-3)", async () => {
      const hostil = fx("slideview.html").replace("<h2>Esophagus</h2>", "<h2>x</h2>").replace(
        "The esophagus is a muscular tube through which food passes from the pharynx to the stomach.",
        "Hola <img src=x onerror=alert(1)><script>alert(2)</script> mundo"
      );
      globalThis.fetch = vi.fn().mockResolvedValue(respuesta(hostil));
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(idCompleto));
      expect(md).toContain("Hola mundo");
      expect(md).not.toMatch(/<img|<script|onerror/i);
    });

    it("un id de ficha ilegible es rechazo", async () => {
      await expect(DescargarAdjuntoSitesHistologia.resolver("ficha:1:a")).rejects.toMatchObject({ tipoPortal: "rechazo" });
    });
  });

  it("sin idArchivo o con prefijo desconocido es rechazo", async () => {
    await expect(DescargarAdjuntoSitesHistologia.resolver("")).rejects.toMatchObject({ tipoPortal: "rechazo" });
    await expect(DescargarAdjuntoSitesHistologia.resolver("drive:1")).rejects.toMatchObject({ tipoPortal: "rechazo" });
  });
});
