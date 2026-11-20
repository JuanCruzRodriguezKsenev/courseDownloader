/**
 * Tests del núcleo puro de la ficha de Histología UNLP.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  FUENTE_FICHA,
  armarIdSeccion,
  armarSeccionMd,
  decodificarEntidades,
  esHistologyGuide,
  extraerDatosSlideview,
  extraerGaleria,
  indiceDeGaleria,
  leerIdSeccion,
  markdownADataUri,
  textoPlano,
  titulosConSufijo,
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

describe("titulosConSufijo (RN-10)", () => {
  it("sin repetidos no cambia nada", () => {
    expect(titulosConSufijo(["A", "B", "C"])).toEqual(["A", "B", "C"]);
  });
  it("el primero queda y los siguientes llevan 2, 3…", () => {
    expect(titulosConSufijo(["A", "A", "B", "A"])).toEqual(["A", "A 2", "B", "A 3"]);
  });
  it("no distingue mayúsculas", () => {
    expect(titulosConSufijo(["MH 1", "mh 1"])).toEqual(["MH 1", "mh 1 2"]);
  });
});

describe("armarSeccionMd", () => {
  const enlace = "https://histologyguide.com/slideview/MH-109-esophagus/14-slide-1.html?x=20504&y=12614&z=25.000";
  const cortes = [
    { titulo: "MH 109 Esophagus", enlace, tejido: "Esophagus (human)", tincion: "Hematoxylin & Eosin", descripcion: "Un tubo muscular." },
    { titulo: "cerebrocoronal_nissl", enlace: "https://microscopiovirtual.fmed.edu.uy/a", tejido: "", tincion: "", descripcion: "" },
    { titulo: "Sin enlace", enlace: "", tejido: "", tincion: "", descripcion: "" },
  ];

  it("frontmatter, un bloque por corte, líneas vacías omitidas y fuente", () => {
    expect(armarSeccionMd({ seccion: "Tejido epitelial", cortes, fecha: "2026-11-19" })).toBe(
      [
        "---",
        "tipo: acceso",
        "revisado: 2026-11-19",
        "proyecto: Histología",
        "---",
        "",
        "# Tejido epitelial",
        "",
        "## MH 109 Esophagus",
        "",
        "- **Tejido:** Esophagus (human)",
        "- **Tinción:** Hematoxylin & Eosin",
        `- **Alta definición:** ${enlace}`,
        "",
        "![[MH 109 Esophagus.png]]",
        "",
        "Un tubo muscular.",
        "",
        "## cerebrocoronal_nissl",
        "",
        "- **Alta definición:** https://microscopiovirtual.fmed.edu.uy/a",
        "",
        "![[cerebrocoronal_nissl.png]]",
        "",
        "## Sin enlace",
        "",
        "![[Sin enlace.png]]",
        "",
        "---",
        `Fuente: ${FUENTE_FICHA}`,
        "",
      ].join("\n")
    );
  });

  it("la data: URI decodifica de vuelta al mismo texto UTF-8", () => {
    const md = armarSeccionMd({ seccion: "Sección ñ", cortes, fecha: "2026-11-19" });
    const uri = markdownADataUri(md);
    expect(uri.startsWith("data:text/markdown;charset=utf-8;base64,")).toBe(true);
    expect(Buffer.from(uri.split(",")[1], "base64").toString("utf-8")).toBe(md);
  });
});

describe("id de sección", () => {
  it("ida y vuelta, con `:` y caracteres raros", () => {
    const campos = {
      seccion: "Glándulas: anexas",
      cortes: [
        { n: 7, titulo: "MH 091: Thick Skin" },
        { n: 12, titulo: "Corte ñ 2" },
      ],
    };
    const id = armarIdSeccion(campos);
    expect(id.startsWith("seccion:")).toBe(true);
    expect(leerIdSeccion(id)).toEqual(campos);
  });

  it("un id ajeno o malformado da null", () => {
    expect(leerIdSeccion("foto:3")).toBe(null);
    expect(leerIdSeccion("ficha:1:a")).toBe(null);
    expect(leerIdSeccion("seccion:S")).toBe(null);
    expect(leerIdSeccion("seccion:S:1")).toBe(null);
    expect(leerIdSeccion("seccion:S:x:t")).toBe(null);
    expect(leerIdSeccion(undefined)).toBe(null);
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
