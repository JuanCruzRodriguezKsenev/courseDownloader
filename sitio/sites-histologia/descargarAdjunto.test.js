/**
 * Tests de resolución de adjuntos de Histología UNLP (Capa 2): corre en el service worker.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import DescargarAdjuntoSitesHistologia, { cortesConEnlace, imagenesConEnlace } from "./descargarAdjunto.js";
import { armarIdSeccion } from "./fichaMd.js";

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

  describe("cortesConEnlace", () => {
    it("devuelve src y enlace tal cual, con x,y,z", () => {
      const cortes = cortesConEnlace(microHtml);
      expect(cortes).toHaveLength(10);
      expect(cortes.map((c) => c.src)).toEqual(imagenesConEnlace(microHtml));
      expect(cortes[0].enlace).toBe("https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html");
      expect(cortes.find((c) => c.enlace.includes("z=25.000")).enlace).toContain("x=20504&y=12614&z=25.000");
    });
  });

  describe("seccion:<…>", () => {
    const cortes = cortesConEnlace(microHtml);
    const idx = (fn) => cortes.findIndex((c) => fn(c.enlace)) + 1;
    const nSlide = idx((e) => e.includes("/slideview/MH-109-esophagus"));
    const nZona = idx((e) => e.includes("z=25.000"));
    const nUdelar = idx((e) => e.includes("microscopiovirtual"));
    const nGal = idx((e) => e.includes("/galleryview/09-cardiovascular-system.html?page=4"));
    const nGal2 = idx((e) => e.includes("/galleryview/09-cardiovascular-system.html") && e.includes("page=11"));
    const id = (...ns) => armarIdSeccion({ seccion: "Tejido epitelial", cortes: ns.map((n) => ({ n, titulo: `Corte ${n}` })) });

    // Cátedra + histologyguide según una tabla url → respuesta.
    const mock = (tabla, catedra = respuesta(microHtml)) => {
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        if (url === URL_LISTADO) return Promise.resolve(catedra);
        return tabla[url] !== undefined ? Promise.resolve(tabla[url]) : Promise.reject(new Error("Failed to fetch"));
      });
    };
    const SLIDE = "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html";

    it("AC-2/AC-3: un bloque por corte del id, en orden, con enlace x,y,z, datos e imagen incrustada", async () => {
      mock({ [SLIDE]: respuesta(fx("slideview.html")) });
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id(nSlide, nZona)));
      expect(md).toMatch(/^---\ntipo: acceso\nrevisado: \d{4}-\d{2}-\d{2}\nproyecto: Histología\n---\n\n# Tejido epitelial\n/);
      expect(md.indexOf(`## Corte ${nSlide}`)).toBeLessThan(md.indexOf(`## Corte ${nZona}`));
      expect(md).toContain(`- **Alta definición:** ${SLIDE}`);
      expect(md).toContain("x=20504&y=12614&z=25.000");
      expect(md).toContain("- **Tejido:** Esophagus (human)");
      expect(md).toContain("- **Tinción:** Hematoxylin & Eosin");
      expect(md).toContain("The esophagus is a muscular tube");
      expect(md).toContain(`![[Corte ${nSlide}.png]]`);
      expect(md).toContain(`![[Corte ${nZona}.png]]`);
      expect(md).toContain("Fuente: Cátedra de Histología, UNLP; Histology Guide (Brelje y Sorenson); uso personal.");
      expect(globalThis.fetch).toHaveBeenCalledWith(URL_LISTADO, expect.objectContaining({ credentials: "include" }));
    });

    it("una galería pide su página de capítulo UNA vez aunque haya dos cortes en ella", async () => {
      const GV = "https://histologyguide.com/galleryview/09-cardiovascular-system.html";
      mock({ [GV]: respuesta(fx("galleryview.html")), [SLIDE]: respuesta(fx("slideview.html")) });
      await DescargarAdjuntoSitesHistologia.resolver(id(nGal, nGal2));
      const pedidos = globalThis.fetch.mock.calls.map((c) => c[0]);
      expect(pedidos.filter((u) => u === GV)).toHaveLength(1);
    });

    it("AC-4: histologyguide.com caído → bloques sin tejido ni tinción, sin lanzar (RN-13)", async () => {
      mock({});
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id(nSlide, nGal)));
      expect(md).toContain(`## Corte ${nSlide}`);
      expect(md).toContain(`- **Alta definición:** ${SLIDE}`);
      expect(md).toContain(`![[Corte ${nGal}.png]]`);
      expect(md).not.toContain("Tejido:");
      expect(md).not.toContain("Tinción:");
    });

    it("AC-10: un host ajeno no se consulta nunca (RN-14)", async () => {
      mock({});
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id(nUdelar)));
      expect(globalThis.fetch.mock.calls.map((c) => c[0])).toEqual([URL_LISTADO]);
      expect(md).toContain("microscopiovirtual.fmed.edu.uy");
      expect(md).not.toContain("Tejido:");
    });

    it("la página de la cátedra en 403 → bloqueo; en 500 → rechazo; caída de red sin tipo", async () => {
      mock({}, respuesta("", 403));
      await expect(DescargarAdjuntoSitesHistologia.resolver(id(1))).rejects.toMatchObject({ tipoPortal: "bloqueo" });
      mock({}, respuesta("", 500));
      await expect(DescargarAdjuntoSitesHistologia.resolver(id(1))).rejects.toMatchObject({ tipoPortal: "rechazo" });
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
      const e = await DescargarAdjuntoSitesHistologia.resolver(id(1)).catch((x) => x);
      expect(e.tipoPortal).toBeUndefined();
    });

    it("una posición que ya no existe sale sin enlace; si no existe ninguna, rechazo", async () => {
      mock({ [SLIDE]: respuesta(fx("slideview.html")) });
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id(nSlide, 99)));
      const bloque = md.split("## Corte 99")[1];
      expect(bloque).toContain("![[Corte 99.png]]");
      expect(bloque).not.toContain("Alta definición");
      await expect(DescargarAdjuntoSitesHistologia.resolver(id(98, 99))).rejects.toMatchObject({ tipoPortal: "rechazo" });
    });

    it("NFR-3: el texto del sitio entra como texto plano, sin etiquetas", async () => {
      const hostil = fx("slideview.html").replace(
        "The esophagus is a muscular tube through which food passes from the pharynx to the stomach.",
        "Hola <img src=x onerror=alert(1)><script>alert(2)</script> mundo"
      );
      mock({ [SLIDE]: respuesta(hostil) });
      const md = decodificar(await DescargarAdjuntoSitesHistologia.resolver(id(nSlide)));
      expect(md).toContain("Hola mundo");
      expect(md).not.toMatch(/<img|<script|onerror/i);
    });

    it("un id ilegible es rechazo, y un `ficha:` viejo cae en prefijo no soportado (rechazo)", async () => {
      await expect(DescargarAdjuntoSitesHistologia.resolver("seccion:S:1")).rejects.toMatchObject({ tipoPortal: "rechazo" });
      await expect(DescargarAdjuntoSitesHistologia.resolver("ficha:1:a:b:c:d")).rejects.toMatchObject({ tipoPortal: "rechazo" });
    });
  });

  it("sin idArchivo o con prefijo desconocido es rechazo", async () => {
    await expect(DescargarAdjuntoSitesHistologia.resolver("")).rejects.toMatchObject({ tipoPortal: "rechazo" });
    await expect(DescargarAdjuntoSitesHistologia.resolver("drive:1")).rejects.toMatchObject({ tipoPortal: "rechazo" });
  });
});
