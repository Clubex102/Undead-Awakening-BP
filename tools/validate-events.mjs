#!/usr/bin/env node
/**
 * Validador de suscripciones a eventos de Undead Awakening.
 *
 * Comprueba que todas las suscripciones usan el espacio de nombres correcto
 * de la API de @minecraft/server. Un evento mal cualificado hace `throw` en
 * tiempo de carga: el plugin principal (main.js) aborta entero y TODOS los
 * modulos importados despues quedan sin ejecutar. Fue lo que ocurrio con
 * `world.afterEvents.scriptEventReceive` (el evento vive en `system`), lo que
 * dejo al caracol sin registrar su componente de bloque.
 *
 * Reglas:
 *   - world.beforeEvents / world.afterEvents  -> eventos del mundo
 *   - system.beforeEvents / system.afterEvents -> eventos del sistema
 *   - scriptEventReceive, startup, worldInitialize, worldLoad -> solo system
 *
 * Uso: node tools/validate-events.mjs
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BP_ROOT = resolve(__dirname, "..");

// Eventos que existen unicamente en system.*Events.
const SYSTEM_ONLY = new Set([
    "scriptEventReceive",
    "startup",
    "worldInitialize",
    "worldLoad",
]);

function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) out.push(...walk(full));
        else if (full.endsWith(".js")) out.push(full);
    }
    return out;
}

const RE = /\b(world|system)\.(beforeEvents|afterEvents)\.([A-Za-z0-9_]+)\.subscribe\s*\(/g;

let problems = 0;
let total = 0;
const scriptsDir = join(BP_ROOT, "scripts");

for (const file of walk(scriptsDir)) {
    const src = readFileSync(file, "utf8");
    let m;
    while ((m = RE.exec(src)) !== null) {
        total++;
        const [full, holder, , event] = m;
        if (holder === "world" && SYSTEM_ONLY.has(event)) {
            const line = src.slice(0, m.index).split("\n").length;
            const rel = file.slice(BP_ROOT.length + 1);
            console.error(`  ERROR  ${rel}:${line}  ${full}`);
            console.error(`         '${event}' solo existe en system.*Events`);
            problems++;
        }
    }
}

console.log("");
console.log("  Validacion de eventos - Undead Awakening");
console.log("  ---------------------------------------------");
console.log(`  Scripts leidos : ${walk(scriptsDir).length}`);
console.log(`  Suscripciones  : ${total}`);
console.log("");

if (problems > 0) {
    console.log(`  RESULTADO: ERROR - ${problems} suscripciones con espacio de nombres incorrecto`);
    process.exit(1);
}

console.log("  RESULTADO: OK - todas las suscripciones usan el espacio de nombres correcto");
