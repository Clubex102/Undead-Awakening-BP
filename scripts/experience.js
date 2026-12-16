// ══════════════════════════════════════════════════════════════════════
//  EXPERIENCIA POR MATAR ZOMBIS
//
//  Por que hace falta esto: los 15 zombis del pack se transforman en
//  cadaver al morir (minecraft:on_death -> udaw:become_corpse ->
//  minecraft:transformation). En ese camino el motor NO concede la
//  experiencia: el loot sale, pero la XP se pierde. El cadaver es
//  puramente visual, asi que la XP se da aqui, al jugador que mata.
//
//  El componente minecraft:experience_reward se ha quitado de los 15
//  zombis del Behavior Pack: si se dejara, el motor podria concederla
//  ademas de esta y el jugador recibiria el doble.
//
//  Cantidades: 3-5 XP al azar (igual que antes) y 5 fijos para el
//  coracero, el zombi mas peligroso del pack.
// ══════════════════════════════════════════════════════════════════════

import { world } from "@minecraft/server";
import { resolveAttacker } from "./globalVar/zombies.js";

// Los 15 zombis del pack (los unicos con transformacion a cadaver).
const XP_TYPES = new Set([
    "udaw:zombiecomun",
    "udaw:zombie_cuirassier",
    "udaw:zombierange",
    "udaw:zombieminer",
    "udaw:zombie_lance",
    "udaw:zombie_igniter",
    "udaw:zombie_shovel",
    "udaw:zombiewc",
    "udaw:zombie_fisher",
    "udaw:zombie_boarder",
    "udaw:plzombie",
    "udaw:pillagerzombie",
    "udaw:vindicatorzombie",
    "udaw:evocatorzombie",
    "udaw:zombietnt",
]);

// XP fija por tipo (solo el coracero).
const XP_FIXED = new Map([
    ["udaw:zombie_cuirassier", 5],
]);

const XP_MIN = 3;
const XP_MAX = 5;

function xpFor(typeId) {
    const fixed = XP_FIXED.get(typeId);
    if (fixed !== undefined) return fixed;
    return XP_MIN + Math.floor(Math.random() * (XP_MAX - XP_MIN + 1));
}

try {
    world.afterEvents.entityDie.subscribe((event) => {
        try {
            const dead = event.deadEntity;
            if (!dead) return;
            const typeId = dead.typeId;
            if (!XP_TYPES.has(typeId)) return;

            // Solo cuenta el jugador que mato al zombi (directo o con
            // proyectil). Si muere por el mundo, no hay XP para nadie.
            const killer = resolveAttacker(event.damageSource);
            if (!killer || killer.typeId !== "minecraft:player") return;
            if (!killer.isValid) return;

            const amount = xpFor(typeId);
            killer.addExperience(amount);
            console.warn(`[experience] ${typeId} -> ${amount} XP para ${killer.name}`);
        } catch (error) {
            console.warn("[experience] error al dar la XP:", error);
        }
    });
    console.warn("[experience] listo: 3-5 XP por zombi (coracero 5)");
} catch (error) {
    console.warn("[experience] no se pudo suscribir a entityDie:", error);
}
