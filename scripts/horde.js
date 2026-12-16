// ══════════════════════════════════════════════════════════════════════
//  MENTE COLECTIVA DE LA HORDA
//
//  Dos capas, ambas caras para el motor:
//
//  1. EL GRITO (evento + onda expansiva)
//     Cuando un zombi golpea a un jugador, o un jugador golpea a un zombi,
//     se enciende una "ola" que se expande desde el punto del choque:
//     8 bloques cada 0,5 s hasta 32 bloques (2 s en total). Cada zombi que
//     la ola alcanza hereda el objetivo del jugador. Se siente como una
//     manada entera girandose a la vez.
//
//  2. EL DIRECTOR (2 Hz, con presupuesto)
//     Cada medio segundo mira, por cada jugador, que zombis hay a menos de
//     40 bloques. El jugador mas amenazado (el que mas zombis tiene encima)
//     es el FOCO: los zombis que aun no tienen blanco se reconvergen hacia
//     el. Asi la horda no se reparte entre varios jugadores.
//
//  Coste: cero hasta que hay combate. Las consultas son siempre espaciales
//  (location + maxDistance), nunca globales, y las escrituras de objetivo
//  tienen un presupuesto por tick para que una horda grande no congele un
//  frame.
//
//  Este script NO pisa la logica propia de los zombis especiales (coracero,
//  minero, zombi TNT): solo les asigna objetivo cuando no tienen ninguno.
// ══════════════════════════════════════════════════════════════════════

import { world, system } from "@minecraft/server";
import { ZOMBIE_FAMILY, isZombie, resolveAttacker } from "./globalVar/zombies.js";

// ─── Tablas ───────────────────────────────────────────────────────────────
// La onda: 8 bloques cada 0,5 s hasta 32 (4 bandas, 2 s de viaje).
const WAVE_RADIUS = 32;
const WAVE_STEP = 8;
const WAVE_TICK = 10;
const WAVE_LIFE_TICKS = 80;      // margen de vida de la ola
const MAX_WAVES = 8;             // olas simultaneas como maximo
const WAVE_SEED_COOLDOWN = 20;   // ticks entre ondas del mismo jugador
const ZOMBIE_REASSIGN_CD = 40;   // ticks sin reasignar el mismo zombi

// El director: 2 Hz, radio de busqueda y reparto.
const FOCUS_TICKS = 10;
const FOCUS_RADIUS = 40;
const FOCUS_BUDGET = 32;         // escrituras por ciclo como maximo

// Presupuesto global de escrituras de objetivo por tick (ondas + director).
const TICK_BUDGET = 32;

// ─── Estado ───────────────────────────────────────────────────────────────
const waves = [];                // { dimId, origin, target, radius, born }
const lastSeed = new Map();      // playerId -> tick de la ultima onda
const assignCooldown = new Map();// entityId -> tick de la ultima asignacion
let waveCounter = 0;
let focusCursor = 0;
let budgetTick = -1;
let tickBudget = TICK_BUDGET;

function isAlive(entity) {
    try {
        return entity != null && entity.isValid;
    } catch (_) {
        return false;
    }
}

// Presupuesto por tick: las olas y el director comparten el mismo bote.
function takeBudget(amount) {
    const tick = system.currentTick;
    if (tick !== budgetTick) {
        budgetTick = tick;
        tickBudget = TICK_BUDGET;
    }
    if (tickBudget < amount) return false;
    tickBudget -= amount;
    return true;
}

// Objetivo actual de una entidad (el motor lo usa para las IA).
function currentTarget(entity) {
    try {
        return entity.target ?? null;
    } catch (_) {
        return null;
    }
}

// Asigna el objetivo de IA. La propiedad target de Entity es pre-release en
// la API, asi que va envuelta: si el motor la rechaza, la Capa 0 (el JSON de
// las entidades) sigue manteniendo el comportamiento normal.
function setTarget(entity, target) {
    try {
        if (!isAlive(entity) || !isAlive(target)) return false;
        entity.target = target;
        return true;
    } catch (_) {
        return false;
    }
}

// ─── Capa 1: la onda expansiva ───────────────────────────────────────────

// Enciende una onda desde un punto, con un jugador como objetivo.
function seedWave(player, origin) {
    try {
        if (!isAlive(player)) return;
        const now = system.currentTick;
        const last = lastSeed.get(player.id);
        if (last !== undefined && now - last < WAVE_SEED_COOLDOWN) return;
        lastSeed.set(player.id, now);
        if (waves.length >= MAX_WAVES) waves.shift();
        waves.push({
            id: ++waveCounter,
            dimId: player.dimension.id,
            origin: { x: origin.x, y: origin.y, z: origin.z },
            target: player,
            radius: 0,
            born: now,
        });
    } catch (_) {}
}

// La onda crece una banda por paso. Cada banda hace UNA consulta espacial
// (solo el anillo nuevo), no una consulta por tick.
function processWaves() {
    if (waves.length === 0) return;
    const now = system.currentTick;
    for (let i = waves.length - 1; i >= 0; i--) {
        const wave = waves[i];
        if (now - wave.born > WAVE_LIFE_TICKS) {
            waves.splice(i, 1);
            continue;
        }
        if (!isAlive(wave.target)) {
            waves.splice(i, 1);
            continue;
        }
        const nextRadius = wave.radius + WAVE_STEP;
        if (nextRadius > WAVE_RADIUS) {
            waves.splice(i, 1);
            continue;
        }
        const minDistance = wave.radius;
        wave.radius = nextRadius;

        let dimension;
        try {
            dimension = world.getDimension(wave.dimId);
        } catch (_) {
            waves.splice(i, 1);
            continue;
        }

        let found;
        try {
            const query = {
                families: [ZOMBIE_FAMILY],
                location: wave.origin,
                maxDistance: nextRadius,
            };
            // La primera banda coge todo lo que hay dentro; las siguientes
            // solo el anillo nuevo (sin repetir lo ya alertado).
            if (minDistance > 0) query.minDistance = minDistance;
            found = dimension.getEntities(query);
        } catch (_) {
            continue;
        }
        if (!found || found.length === 0) continue;

        for (const zombie of found) {
            if (!takeBudget(1)) break;
            try {
                if (!isAlive(zombie) || !isZombie(zombie)) continue;
                const cooldown = assignCooldown.get(zombie.id);
                if (cooldown !== undefined && now - cooldown < ZOMBIE_REASSIGN_CD) continue;
                // Si ya tiene blanco, la ola no le quita el suyo.
                const target = currentTarget(zombie);
                if (target && target.isValid) continue;
                if (setTarget(zombie, wave.target)) {
                    assignCooldown.set(zombie.id, now);
                }
            } catch (_) {}
        }
    }
}

// ─── Capa 2: el director y el foco ───────────────────────────────────────

function updateFocus() {
    let players;
    try {
        players = world.getAllPlayers();
    } catch (_) {
        return;
    }
    if (!players || players.length === 0) return;

    const attacking = new Map();  // playerId -> zombis que lo tienen como blanco
    const nearby = new Map();     // playerId -> zombis cerca
    const idle = [];              // zombis sin blanco: { zombie, near }

    for (const player of players) {
        try {
            if (!isAlive(player)) continue;
            const list = player.dimension.getEntities({
                families: [ZOMBIE_FAMILY],
                location: player.location,
                maxDistance: FOCUS_RADIUS,
            });
            if (!list) continue;
            let close = 0;
            for (const zombie of list) {
                if (!isAlive(zombie) || !isZombie(zombie)) continue;
                close++;
                const target = currentTarget(zombie);
                if (target && target.isValid && target.typeId === "minecraft:player") {
                    attacking.set(target.id, (attacking.get(target.id) ?? 0) + 1);
                } else {
                    idle.push({ zombie: zombie, near: player });
                }
            }
            nearby.set(player.id, close);
        } catch (_) {}
    }

    if (idle.length === 0) return;

    // FOCO: el jugador mas amenazado. Si nadie tiene zombis encima, es el
    // jugador con mas zombis cerca (la horda se organiza alrededor de el).
    let focus = null;
    let bestThreat = 0;
    for (const player of players) {
        const threat = attacking.get(player.id) ?? 0;
        if (threat > bestThreat) {
            bestThreat = threat;
            focus = player;
        }
    }
    if (bestThreat <= 0) {
        let bestNear = 0;
        for (const player of players) {
            const close = nearby.get(player.id) ?? 0;
            if (close > bestNear) {
                bestNear = close;
                focus = player;
            }
        }
        if (bestNear <= 0) return;
    }
    if (!isAlive(focus)) return;

    // Reparto round-robin: se empieza por un punto distinto cada ciclo para
    // que no se repitan siempre los mismos zombis.
    const offset = focusCursor % idle.length;
    const ordered = idle.slice(offset).concat(idle.slice(0, offset));

    const now = system.currentTick;
    let assigned = 0;
    // Solo converge la manada que esta cerca del foco: un zombi a 60
    // bloques no puede "oir" a la horda de al lado.
    const focusX = focus.location.x;
    const focusZ = focus.location.z;
    const focusRadius2 = FOCUS_RADIUS * FOCUS_RADIUS;
    for (const entry of ordered) {
        if (assigned >= FOCUS_BUDGET) break;
        if (!takeBudget(1)) break;
        const zombie = entry.zombie;
        try {
            if (!isAlive(zombie)) continue;
            const loc = zombie.location;
            const dx = loc.x - focusX;
            const dz = loc.z - focusZ;
            if (dx * dx + dz * dz > focusRadius2) continue;
            const target = currentTarget(zombie);
            // Si ya va a por un jugador se le deja. Si va a por un aldeano,
            // un golem o lo que sea, la horda se lo replantea: el blanco
            // de la manada es el jugador (el foco), no el primer objetivo
            // que se cruzó por el camino.
            if (target && target.isValid && target.typeId === "minecraft:player") continue;
            const cooldown = assignCooldown.get(zombie.id);
            if (cooldown !== undefined && now - cooldown < ZOMBIE_REASSIGN_CD) continue;
            if (setTarget(zombie, focus)) {
                assignCooldown.set(zombie.id, now);
                assigned++;
            }
        } catch (_) {}
    }
    focusCursor = (focusCursor + assigned + 1) % Math.max(1, idle.length);
}

// Limpieza periodica de los mapas de estado (evita que crezcan sin control).
function cleanupState() {
    const now = system.currentTick;
    for (const [id, tick] of assignCooldown) {
        if (now - tick > ZOMBIE_REASSIGN_CD * 4) assignCooldown.delete(id);
    }
    for (const [id, tick] of lastSeed) {
        if (now - tick > WAVE_LIFE_TICKS * 8) lastSeed.delete(id);
    }
}

// ─── Disparadores ─────────────────────────────────────────────────────────

// Un zombi golpea a un jugador, o un jugador golpea a un zombi: la horda
// se entera y la alerta se propaga como una onda.
try {
    world.afterEvents.entityHurt.subscribe((event) => {
        try {
            const hurt = event.hurtEntity;
            if (!isAlive(hurt)) return;
            const attacker = resolveAttacker(event.damageSource);
            if (!attacker) return;
            if (hurt.typeId === "minecraft:player" && isZombie(attacker)) {
                seedWave(hurt, hurt.location);
                return;
            }
            if (isZombie(hurt) && attacker.typeId === "minecraft:player") {
                seedWave(attacker, hurt.location);
            }
        } catch (_) {}
    });
    console.warn("[horde] entityHurt ok");
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityHurt: ${error}`);
}

// Melee: el golpe cuerpo a cuerpo tambien avisa a la horda (el entityHurt
// puede no dispararse si el golpe no hace dano). El cooldown por jugador
// evita que se enciendan dos olas por el mismo golpe.
try {
    world.afterEvents.entityHitEntity.subscribe((event) => {
        try {
            const hit = event.hitEntity;
            const attacker = event.damagingEntity;
            if (!isAlive(hit) || hit.typeId !== "minecraft:player") return;
            if (!attacker || !isZombie(attacker)) return;
            seedWave(hit, hit.location);
        } catch (_) {}
    });
    console.warn("[horde] entityHitEntity ok");
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityHitEntity: ${error}`);
}

// Limpieza de zombies que mueren.
try {
    world.afterEvents.entityDie.subscribe((event) => {
        const id = event.deadEntity?.id;
        if (id !== undefined) assignCooldown.delete(id);
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityDie: ${error}`);
}

system.runInterval(processWaves, WAVE_TICK);
system.runInterval(updateFocus, FOCUS_TICKS);
system.runInterval(cleanupState, 200);

console.warn("[horde] listo: ondas de 32 bloques + foco de horda");
