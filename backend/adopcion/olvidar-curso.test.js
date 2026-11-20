import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { ejecutarOlvido, parseArgs } from "./olvidar-curso.js";
import { NOMBRE_INDICE, serializarIndice } from "../../core/destino/indice.ts";

const md5 = (t) => crypto.createHash("md5").update(t).digest("hex");
const CURSO = "sites-histologia:microfotografias";
const OTRO = "google-classroom:c1";

describe("backend/adopcion/olvidar-curso.js", () => {
  let raiz = "";
  let rutaIndice = "";
  const log = () => {};

  beforeEach(async () => {
    raiz = await fs.mkdtemp(path.join(os.tmpdir(), "cd-test-olvidar-"));
    rutaIndice = path.join(raiz, NOMBRE_INDICE);
    await fs.mkdir(path.join(raiz, "Med"), { recursive: true });
    await fs.writeFile(path.join(raiz, "Med", "ok.png"), "uno");
    await fs.writeFile(path.join(raiz, "Med", "cambiado.png"), "editado por el usuario");
    await fs.writeFile(path.join(raiz, "Med", "ajeno.pdf"), "otro curso");
    const arch = (curso, nombre, contenido) => ({ curso, nombre, ruta: "Med", md5: md5(contenido), original: nombre });
    const indice = {
      version: 1,
      cursos: {
        [CURSO]: { nombre: "Micro", materia: "Med", docente: "", temas: {} },
        [OTRO]: { nombre: "Otro", materia: "Med", docente: "", temas: {} },
      },
      archivos: {
        [`${CURSO}:a`]: arch(CURSO, "ok.png", "uno"),
        [`${CURSO}:b`]: arch(CURSO, "faltante.png", "x"),
        [`${CURSO}:c`]: arch(CURSO, "cambiado.png", "contenido original"),
        [`${OTRO}:d`]: arch(OTRO, "ajeno.pdf", "otro curso"),
      },
    };
    await fs.writeFile(rutaIndice, serializarIndice(indice), "utf8");
  });

  afterEach(async () => {
    await fs.rm(raiz, { recursive: true, force: true }).catch(() => {});
  });

  const existe = (rel) => fs.stat(path.join(raiz, rel)).then(() => true, () => false);

  it("parseArgs lee --raiz, --curso y --aplicar", () => {
    expect(parseArgs(["--raiz", "/x", "--curso", "c", "--aplicar"])).toEqual({ raiz: "/x", curso: "c", aplicar: true });
    expect(parseArgs([]).aplicar).toBe(false);
  });

  it("sin --aplicar: disco e índice idénticos byte a byte", async () => {
    const antes = await fs.readFile(rutaIndice, "utf8");
    const r = await ejecutarOlvido({ raiz, curso: CURSO, aplicar: false }, log);
    expect(r.codigo).toBe(0);
    expect(r.plan.map((p) => p.accion).sort()).toEqual(["borrar", "conservar", "solo-indice"]);
    expect(await fs.readFile(rutaIndice, "utf8")).toBe(antes);
    expect(await existe("Med/ok.png")).toBe(true);
  });

  it("con --aplicar: borra lo idéntico, saca lo faltante, conserva lo editado y no toca otro curso", async () => {
    const antes = JSON.parse(await fs.readFile(rutaIndice, "utf8"));
    const r = await ejecutarOlvido({ raiz, curso: CURSO, aplicar: true }, log);
    expect(r.codigo).toBe(0);
    expect(await existe("Med/ok.png")).toBe(false);
    expect(await existe("Med/cambiado.png")).toBe(true);
    expect(await existe("Med/ajeno.pdf")).toBe(true);
    const despues = JSON.parse(await fs.readFile(rutaIndice, "utf8"));
    expect(Object.keys(despues.archivos).sort()).toEqual([`${OTRO}:d`, `${CURSO}:c`]);
    expect(despues.cursos).toEqual(antes.cursos);
  });

  it("--curso inexistente: código 1 y nada tocado", async () => {
    const antes = await fs.readFile(rutaIndice, "utf8");
    const r = await ejecutarOlvido({ raiz, curso: "no:existe", aplicar: true }, log);
    expect(r.codigo).toBe(1);
    expect(await fs.readFile(rutaIndice, "utf8")).toBe(antes);
    expect(await existe("Med/ok.png")).toBe(true);
  });

  it("sin --raiz o --curso: código 1", async () => {
    expect((await ejecutarOlvido({ raiz: "", curso: CURSO, aplicar: false }, log)).codigo).toBe(1);
  });

  it("una ruta que sale de la raíz se conserva", async () => {
    const ind = JSON.parse(await fs.readFile(rutaIndice, "utf8"));
    ind.archivos[`${CURSO}:z`] = { curso: CURSO, nombre: "x.png", ruta: "../afuera", md5: md5("x"), original: "x" };
    await fs.writeFile(rutaIndice, serializarIndice(ind), "utf8");
    const r = await ejecutarOlvido({ raiz, curso: CURSO, aplicar: false }, log);
    expect(r.plan.find((p) => p.clave.endsWith(":z")).accion).toBe("conservar");
  });
});
