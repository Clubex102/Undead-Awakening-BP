// Auditoria de imports del Behavior Pack: comprueba que TODO lo que se
// importa existe de verdad, en la API 2.4.0 y en los modulos locales.
// Un solo import inexistente hace que Bedrock no cargue NINGUN script del
// addon (y que todos los componentes custom salgan "not registered").
//
// Uso: node tools/audit-imports.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BP_ROOT = resolve(__dirname, "..");
const SCRIPTS_DIR = join(BP_ROOT, "scripts");

// La version de la API se lee del manifest: asi la auditoria siempre mira
// exactamente la misma version que declara el pack.
function readApiVersion() {
    const manifest = JSON.parse(readFileSync(join(BP_ROOT, "manifest.json"), "utf8"));
    for (const dep of manifest.dependencies ?? []) {
        if (dep.module_name === "@minecraft/server") return dep.version;
    }
    return "2.4.0";
}
const API_VERSION = readApiVersion();

function walk(dir, out = []) {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (full.endsWith(".js")) out.push(full);
    }
    return out;
}

const files = walk(SCRIPTS_DIR);

/* ── 1. exports reales de @minecraft/server 2.4.0 ── */

const url = `https://unpkg.com/@minecraft/server@${API_VERSION}/index.d.ts`;
const response = await fetch(url);
if (!response.ok) {
    console.error(`No se pudo descargar ${url}: ${response.status}`);
    process.exit(1);
}
const dts = await response.text();

const apiExports = new Set();
for (const m of dts.matchAll(
    /export\s+(?:declare\s+)?(?:abstract\s+)?(?:class|interface|enum|function|const|type|namespace)\s+([A-Za-z0-9_]+)/g,
)) apiExports.add(m[1]);

/* ── 2. exports de los modulos locales ── */

const localExports = new Map(); // ruta -> Set(nombres)
for (const file of files) {
    const src = readFileSync(file, "utf8");
    const names = new Set();
    for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
    for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
        for (const part of m[1].split(",")) {
            const clean = part.trim().split(/\s+as\s+/).pop().trim();
            if (clean) names.add(clean);
        }
    }
    localExports.set(file, names);
}

/* ── 3. revision de cada import ── */

const problems = [];

for (const file of files) {
    const src = readFileSync(file, "utf8");
    const rel = file.slice(BP_ROOT.length + 1);

    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
        const spec = m[2];
        const imported = m[1]
            .split(",")
            .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
            .filter(Boolean);

        let available = null;
        let label = spec;

        if (spec === "@minecraft/server") {
            available = apiExports;
        } else if (spec.startsWith(".")) {
            // Bedrock resuelve los imports locales sin extension (.js).
            const target = resolve(dirname(file), spec);
            const withExt = `${target}.js`;
            available = localExports.get(target) ?? localExports.get(withExt);
            if (!available) {
                problems.push(`${rel}: no existe el modulo local "${spec}"`);
                continue;
            }
            label = spec;
        } else {
            continue; // modulos de terceros: no los auditamos
        }

        for (const name of imported) {
            if (!available.has(name)) {
                problems.push(`${rel}: "${name}" no existe en ${label}`);
            }
        }
    }
}

console.log("");
console.log("  Auditoria de imports - Undead Awakening");
console.log("  ---------------------------------------");
console.log(`  API            : @minecraft/server ${API_VERSION} (${apiExports.size} exports)`);
console.log(`  Scripts leidos : ${files.length}`);
console.log("");

if (problems.length) {
    for (const p of problems) console.log(`    x ${p}`);
    console.log("");
    console.log(`  RESULTADO: FALLIDO - ${problems.length} imports rotos`);
    console.log("");
    process.exit(1);
}

console.log("  RESULTADO: OK - todos los imports existen");
console.log("");
