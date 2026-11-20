/**
 * COMANDO: OLVIDAR LO BAJADO DE UN CURSO (V1.0.0)
 * ==========================================================================
 * CHANGELOG v1.0.0:
 * - [PLAN 44 / RN-19] Nace para que Juan pueda rebajar un curso entero con otra estructura de
 *   carpetas o de nombres sin editar el índice a mano: borra los archivos que el índice registra
 *   para ese curso (sólo los que siguen siendo EXACTAMENTE lo bajado, por md5) y saca sus entradas
 *   de `archivos`. No toca `cursos` (la asociación con la materia queda) ni otro curso.
 * ==========================================================================
 *
 *   bun backend/adopcion/olvidar-curso.js --raiz <carpeta> --curso <claveCurso> [--aplicar]
 *
 * Sin `--aplicar` es un ensayo: lista qué haría y no toca nada. Correrlo SIN descargas en curso:
 * el candado del índice es por proceso, y una descarga del backend escribiendo a la vez podría
 * agregar una entrada que este comando no vio.
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { leerIndice, modificarIndice } from "../destino/indiceServicio.js";
import { esRutaBajo } from "../destino/rutas.js";
import { md5Archivo } from "../destino/md5.js";

export function parseArgs(argv = process.argv.slice(2)) {
  const opts = { raiz: "", curso: "", aplicar: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--raiz" && argv[i + 1]) {
      opts.raiz = argv[++i].replace(/^~(?=$|\/)/, os.homedir());
    } else if (arg === "--curso" && argv[i + 1]) {
      opts.curso = argv[++i];
    } else if (arg === "--aplicar") {
      opts.aplicar = true;
    }
  }
  return opts;
}

/**
 * Clasifica cada archivo del curso en el índice: `borrar` (existe y su md5 coincide), `solo-indice`
 * (no existe) o `conservar` (existe con otro md5, o su ruta cae fuera de la raíz).
 */
export async function planificar(indice, raiz, claveCurso) {
  const plan = [];
  for (const [clave, a] of Object.entries(indice.archivos || {})) {
    if (a.curso !== claveCurso) continue;
    const abs = path.resolve(raiz, a.ruta || "", a.nombre);
    const rel = path.join(a.ruta || "", a.nombre);
    if (!esRutaBajo(raiz, abs) || abs === path.resolve(raiz)) {
      plan.push({ clave, ruta: rel, abs, accion: "conservar", motivo: "fuera de la raíz" });
      continue;
    }
    let existe = true;
    try {
      const st = await fs.stat(abs);
      if (!st.isFile()) existe = false;
    } catch {
      existe = false;
    }
    if (!existe) {
      plan.push({ clave, ruta: rel, abs, accion: "solo-indice" });
      continue;
    }
    const md5 = await md5Archivo(abs);
    plan.push(
      md5 === String(a.md5 || "").toLowerCase()
        ? { clave, ruta: rel, abs, accion: "borrar" }
        : { clave, ruta: rel, abs, accion: "conservar", motivo: "otro contenido" }
    );
  }
  return plan;
}

const ETIQUETA = { borrar: "borrar", "solo-indice": "sólo índice", conservar: "conservar" };

export async function ejecutarOlvido(opciones = parseArgs(), log = console.log) {
  const { raiz, curso, aplicar } = opciones;
  if (!raiz || !curso) {
    log("Uso: bun backend/adopcion/olvidar-curso.js --raiz <carpeta> --curso <claveCurso> [--aplicar]");
    return { codigo: 1, plan: [] };
  }
  const indice = await leerIndice(raiz);
  if (!indice.cursos || !indice.cursos[curso]) {
    log(`El curso «${curso}» no está en el índice de ${raiz}.`);
    return { codigo: 1, plan: [] };
  }

  const plan = await planificar(indice, raiz, curso);
  for (const p of plan) log(`${ETIQUETA[p.accion]} | ${p.ruta}${p.motivo ? ` (${p.motivo})` : ""}`);
  const total = (a) => plan.filter((p) => p.accion === a).length;
  log(
    `${plan.length} archivos del curso: ${total("borrar")} «borrar», ${total("solo-indice")} «sólo índice», ${total("conservar")} «conservar».`
  );

  if (!aplicar) {
    log("Ensayo: no se tocó nada. Con --aplicar se borra y se saca del índice (sin descargas en curso).");
    return { codigo: 0, plan };
  }

  for (const p of plan.filter((x) => x.accion === "borrar")) await fs.unlink(p.abs);
  const quitar = new Set(plan.filter((x) => x.accion !== "conservar").map((x) => x.clave));
  await modificarIndice(raiz, (ind) => {
    for (const clave of quitar) delete ind.archivos[clave];
    return ind;
  });
  log(`Hecho: ${total("borrar")} archivos borrados, ${quitar.size} entradas sacadas del índice.`);
  return { codigo: 0, plan };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  ejecutarOlvido()
    .then((r) => process.exit(r.codigo))
    .catch((e) => {
      console.error(`Error: ${e.message}`);
      process.exit(1);
    });
}
