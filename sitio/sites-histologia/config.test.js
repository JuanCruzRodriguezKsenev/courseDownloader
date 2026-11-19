/**
 * Tests de configuración de SitioSitesHistologia (Capa 2).
 */
import { describe, it, expect } from "vitest";
import "./descargarAdjunto.js";
import "./scraper.js";
import "./parserTitulos.js";
import SitioSitesHistologia from "./config.ts";

const matchPatternARegex = (patron) => {
  const escapado = patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escapado}$`);
};

describe("SitioSitesHistologia", () => {
  it("cumple el descriptor de PuertoSitio", () => {
    expect(SitioSitesHistologia.id).toBe("sites-histologia");
    expect(SitioSitesHistologia.nombre).toBe("Histología UNLP");
    expect(SitioSitesHistologia.urlSondeoInternet).toBe("https://sites.google.com/favicon.ico");
    expect(SitioSitesHistologia.patronPestañas).toBe("https://sites.google.com/view/catedrahistologia*");
    expect(SitioSitesHistologia.urlListado).toBe(
      "https://sites.google.com/view/catedrahistologia/ciclo2026/microfotografias"
    );
    expect(SitioSitesHistologia.topeEscaneoMs).toBe(60000);
    expect(SitioSitesHistologia.credencialesAdjunto).toBe("include");
    expect(SitioSitesHistologia.destinoPorIndice).toBe(true);
    expect(typeof SitioSitesHistologia.completarEscaneo).toBe("function");
  });

  it("patronPestañas y los permisos de host cubren la cátedra y rechazan otras", () => {
    const regexPestañas = matchPatternARegex(SitioSitesHistologia.patronPestañas);
    const manifiesto = [
      "https://sites.google.com/view/catedrahistologia",
      "https://sites.google.com/view/catedrahistologia/*",
    ].map(matchPatternARegex);
    const validas = [
      "https://sites.google.com/view/catedrahistologia",
      "https://sites.google.com/view/catedrahistologia/ciclo2026/parciales",
    ];
    const invalidas = ["https://sites.google.com/ing.unlp.edu.ar/matec", "https://sites.google.com/view/otrosite"];
    for (const u of validas) {
      expect(regexPestañas.test(u), u).toBe(true);
      expect(manifiesto.some((r) => r.test(u)), u).toBe(true);
    }
    for (const u of invalidas) {
      expect(regexPestañas.test(u), u).toBe(false);
      expect(manifiesto.some((r) => r.test(u)), u).toBe(false);
    }
  });

  it("esPaginaDelSitio y claveDeListado: cualquier página de la cátedra lista las microfotografías (RN-2)", () => {
    expect(SitioSitesHistologia.esPaginaDelSitio("https://sites.google.com/view/catedrahistologia/ciclo2026/parciales")).toBe(true);
    expect(SitioSitesHistologia.esPaginaDelSitio("https://sites.google.com/view/otro")).toBe(false);
    expect(SitioSitesHistologia.esPaginaDelSitio(undefined)).toBe(false);
    expect(SitioSitesHistologia.claveDeListado?.("https://sites.google.com/view/catedrahistologia/catedra")).toBe("microfotografias");
    expect(SitioSitesHistologia.claveDeListado?.("https://otra.com")).toBe(undefined);
  });

  it("resolverManifiesto rechaza: no hay HLS", async () => {
    await expect(SitioSitesHistologia.resolverManifiesto("https://x")).rejects.toMatchObject({ tipoPortal: "rechazo" });
  });

  it("resolverAdjunto delega en DescargarAdjuntoSitesHistologia", async () => {
    await expect(SitioSitesHistologia.resolverAdjunto?.("foto:0")).rejects.toMatchObject({ tipoPortal: "rechazo" });
  });

  it("clasificarCarpeta devuelve la sección (RN-9)", () => {
    const res = SitioSitesHistologia.clasificarCarpeta("MH 109 Esophagus", "Histología › Tejido epitelial");
    expect(res.catedra).toBe("COMUN");
    expect(res.carpeta).toMatch(/tejido.*epitelial/i);
  });

  it("parsearTitulo no toca el título", () => {
    expect(SitioSitesHistologia.parsearTitulo("MH 109 Esophagus")).toBe("MH 109 Esophagus");
  });

  it("faceta es inerte", () => {
    expect(SitioSitesHistologia.faceta.id).toBe("ninguna");
    expect(SitioSitesHistologia.faceta.leer({})).toBe("COMUN");
    expect(SitioSitesHistologia.faceta.ordenar("a", "b")).toBe(0);
  });
});
