/**
 * Tests de parserTitulos de Histología UNLP (Capa 2).
 */
import { describe, it, expect } from "vitest";
import ParserTitulosSitesHistologia from "./parserTitulos.js";

describe("ParserTitulosSitesHistologia.clasificarCarpeta", () => {
  it("la carpeta sale de la sección del módulo", () => {
    const r = ParserTitulosSitesHistologia.clasificarCarpeta("MH 109 Esophagus", "Histología › Tejido epitelial");
    expect(r.catedra).toBe("COMUN");
    expect(r.carpeta).toMatch(/^tejido.*epitelial$/i);
  });

  it("sin módulo cae en un respaldo", () => {
    expect(ParserTitulosSitesHistologia.clasificarCarpeta("x", "").carpeta).toMatch(/histolog/i);
  });
});
