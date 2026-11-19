/**
 * Tests del núcleo puro de la ficha de Histología UNLP.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  FUENTE_FICHA,
  armarFichaMd,
  armarIdFicha,
  decodificarEntidades,
  esHistologyGuide,
  extraerDatosSlideview,
  extraerGaleria,
  indiceDeGaleria,
  leerIdFicha,
  markdownADataUri,
  textoPlano,
  urlDeAnotacion,
} from "./fichaMd.js";

const fx = (n) => fs.readFileSync(path.join(__dirname, "__fixtures__", n), "utf-8");

describe("textoPlano / decodificarEntidades", () => {
  it("saca etiquetas, decodifica entidades y colapsa espacios", () => {
    expect(textoPlano("Hematoxylin &amp; Eosin<br>(human)")).toBe("Hematoxylin & Eosin (human)");
    expect(decodificarEntidades("&#233;&#x41;&nbsp;&desconocida;")).toBe("éA &desconocida;");
  });

  it("no deja pasar etiquetas ni scripts (NFR-3)", () => {
    expect(textoPlano('<script>alert(1)</script><b>a</b><img src=x onerror=y>')).toBe("a");
  });
});

describe("extraerDatosSlideview", () => {
  it("lee nombre, tejido, tinción y descripción del corte MH 109 Esophagus", () => {
    const d = extraerDatosSlideview(fx("slideview.html"));
    expect(d.titulo).toBe("MH 109 Esophagus");
    expect(d.nombre).toBe("MH 109 Esophagus");
    expect(d.tejido).toBe("Esophagus (human)");
    expect(d.tincion).toBe("Hematoxylin & Eosin");
    expect(d.descripcion.startsWith("The esophagus is a muscular tube")).toBe(true);
    expect(d.descripcion).toContain("four layers characteristic");
    // sin la lista de estructuras
    expect(d.descripcion).not.toContain("Mucosa");
  });

  it("un HTML sin datos deja los campos vacíos sin lanzar", () => {
    expect(extraerDatosSlideview("<html></html>")).toEqual({ titulo: "", nombre: "", tejido: "", tincion: "", descripcion: "" });
    expect(extraerDatosSlideview(undefined).tejido).toBe("");
  });
});

describe("extraerGaleria / indiceDeGaleria", () => {
  it("galleryview: 25 cortes, `page` es 1-based", () => {
    const { anotaciones, titulos } = extraerGaleria(fx("galleryview.html"));
    expect(anotaciones).toHaveLength(25);
    expect(titulos).toHaveLength(25);
    const i = indiceDeGaleria("https://histologyguide.com/galleryview/18-female-reproductive-system.html?page=13&x=1&y=2", 25);
    expect(i).toBe(12);
    expect(titulos[i]).toBe("MH 165 Uterus");
    expect(anotaciones[i]).toBe("/slideview/MH-165-uterus/18-slide-1");
    expect(urlDeAnotacion(anotaciones[i])).toBe("https://histologyguide.com/slideview/MH-165-uterus/18-slide-1.html");
  });

  it("sin page (o inválido o fuera de rango) usa el primero o el último", () => {
    expect(indiceDeGaleria("https://histologyguide.com/gallery/11-skin.html?p=42997&q=25438", 13)).toBe(0);
    expect(indiceDeGaleria("https://histologyguide.com/gallery/x.html?page=0", 13)).toBe(0);
    expect(indiceDeGaleria("https://histologyguide.com/gallery/x.html?page=99", 13)).toBe(12);
    expect(indiceDeGaleria("no es una url", 13)).toBe(0);
  });

  it("gallery sin `page`: el primer corte del capítulo", () => {
    const { titulos } = extraerGaleria(fx("gallery.html"));
    expect(titulos[indiceDeGaleria("https://histologyguide.com/gallery/11-skin.html?p=1&q=2", titulos.length)]).toBe("MH 091 Thick Skin");
  });
});

describe("armarFichaMd", () => {
  const base = {
    titulo: "MH 109 Esophagus",
    seccion: "Tejido epitelial",
    enlace: "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html?x=20504&y=12614&z=25.000",
    tejido: "Esophagus (human)",
    tincion: "Hematoxylin & Eosin",
    descripcion: "Un tubo muscular.",
    fecha: "2026-11-19",
  };

  it("frontmatter, título, campos, enlace con x,y,z, imagen incrustada y fuente", () => {
    expect(armarFichaMd(base)).toBe(
      [
        "---",
        "tipo: acceso",
        "revisado: 2026-11-19",
        "proyecto: Histología",
        "---",
        "",
        "# MH 109 Esophagus",
        "",
        "- **Sección:** Tejido epitelial",
        "- **Tejido:** Esophagus (human)",
        "- **Tinción:** Hematoxylin & Eosin",
        "- **Alta definición:** https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html?x=20504&y=12614&z=25.000",
        "",
        "![[MH 109 Esophagus.png]]",
        "",
        "Un tubo muscular.",
        "",
        "---",
        `Fuente: ${FUENTE_FICHA}`,
        "",
      ].join("\n")
    );
  });

  it("sin tejido, tinción ni descripción se omiten (RN-7)", () => {
    const md = armarFichaMd({ ...base, tejido: "", tincion: "", descripcion: "" });
    expect(md).not.toContain("Tejido:");
    expect(md).not.toContain("Tinción:");
    expect(md).toContain("- **Alta definición:**");
    expect(md).toContain("![[MH 109 Esophagus.png]]");
    expect(md).toContain("Fuente:");
  });

  it("la data: URI decodifica de vuelta al mismo texto UTF-8", () => {
    const md = armarFichaMd(base);
    const uri = markdownADataUri(md);
    expect(uri.startsWith("data:text/markdown;charset=utf-8;base64,")).toBe(true);
    expect(Buffer.from(uri.split(",")[1], "base64").toString("utf-8")).toBe(md);
  });
});

describe("id de ficha", () => {
  it("ida y vuelta, con `:` y caracteres raros en cada campo", () => {
    const campos = {
      n: 7,
      enlace: "https://histologyguide.com/gallery/03.html?page=11&p=1:2",
      titulo: "MH 091: Thick Skin",
      seccion: "Glándulas anexas",
      urlDatos: "https://histologyguide.com/slideview/x/y.html",
    };
    expect(leerIdFicha(armarIdFicha(campos))).toEqual(campos);
  });

  it("un id ajeno o malformado da null", () => {
    expect(leerIdFicha("foto:3")).toBe(null);
    expect(leerIdFicha("ficha:1:a")).toBe(null);
    expect(leerIdFicha(undefined)).toBe(null);
  });
});

describe("esHistologyGuide", () => {
  it("con y sin www; no UdelaR ni histomap", () => {
    expect(esHistologyGuide("https://histologyguide.com/slideview/x")).toBe(true);
    expect(esHistologyGuide("https://www.histologyguide.com/slideview/x")).toBe(true);
    expect(esHistologyGuide("https://microscopiovirtual.fmed.edu.uy/a")).toBe(false);
    expect(esHistologyGuide("http://www.histomap.ar/x")).toBe(false);
    expect(esHistologyGuide("nada")).toBe(false);
  });
});
