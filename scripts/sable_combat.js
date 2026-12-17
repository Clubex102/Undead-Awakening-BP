/**
 * Combate de los sables: 4 modos de tajo, animacion en tercera persona y
 * dano aplicado por el script.
 *
 * - Click izquierdo (el motor golpea con el sable): arranca el tajo del modo
 *   actual. El ARMA no hace dano (minecraft:damage = 0): el script decide
 *   cuanto se hace y lo aplica en el fotograma de impacto de la animacion.
 * - Click derecho (usar el item): cambia de modo de tajo. El modo actual se
 *   muestra en el action bar con una flecha.
 * - Mientras un tajo esta en marcha el jugador lleva debilidad 10 sin
 *   particulas y no puede encadenar otro tajo.
 *
 * Los tiempos de impacto son los de las animaciones (las 4 duran lo mismo,
 * 1,1667 s): up 0,50 s, down 0,30 s, left 0,50 s y right 0,60 s.
 */

import { EntityEquippableComponent, EntityHealthComponent, EntityEnchantableComponent, EquipmentSlot, system, world } from "@minecraft/server";
import { raw } from "./i18n.js";

/* ================= CONFIGURACION ================= */

// Dano base de cada sable: es el valor que declaraba "minecraft:damage" en su
// item (cobre 6, hierro 7, diamante 8). El script lo usa de referencia para
// los modos que bonifican o recortan el dano.
const SABER_DAMAGE = {
    "udaw:copper_sable": 6,
    "udaw:iron_sable": 7,
    "udaw:diamond_sable": 8,
};

// Orden del ciclo (click derecho). El modo inicial es "right": dano base y un
// solo objetivo, para no castigar a quien acaba de coger el sable.
const MODES = ["up", "down", "left", "right"];
const DEFAULT_MODE = "right";

// Configuracion de cada tajo.
//   impact : tick del impacto (1 tick = 0,05 s), el que marca la animacion.
//   delta  : puntos de dano sobre el dano base del sable.
//   pierce : cuantos enemigos alcanza la hoja, de cerca hacia atras.
//   arc    : anchura lateral del tajo, en bloques.
//   minY/maxY : altura que barre la hoja (el origen esta a los pies).
const MODE_CONFIG = {
    up: {
        anim: "animation.humanoid.sable_tpp_up",
        impact: 10,          // 0,50 s
        delta: +2,
        pierce: 2,
        reach: 3,
        arc: 2.0,
        minY: -1.0,
        maxY: 2.5,
        arrow: "↑",
        key: "udaw.sable.mode.up",
    },
    down: {
        anim: "animation.humanoid.sable_tpp_down",
        impact: 6,           // 0,30 s
        delta: -2,
        pierce: 3,
        reach: 3,
        arc: 2.0,
        minY: -2.5,
        maxY: 1.0,
        arrow: "↓",
        key: "udaw.sable.mode.down",
    },
    left: {
        anim: "animation.humanoid.sable_tpp_left",
        impact: 10,          // 0,50 s
        delta: 0,
        pierce: 1,
        reach: 3,
        arc: 1.5,
        minY: -1.5,
        maxY: 1.5,
        arrow: "←",
        key: "udaw.sable.mode.left",
    },
    right: {
        anim: "animation.humanoid.sable_tpp_right",
        impact: 12,          // 0,60 s
        delta: 0,
        pierce: 1,
        reach: 3,
        arc: 1.5,
        minY: -1.5,
        maxY: 1.5,
        arrow: "→",
        key: "udaw.sable.mode.right",
    },
};

// Las 4 animaciones duran lo mismo (1,1667 s = 23,3 ticks): el tajo bloquea
// ese tiempo y la debilidad dura lo que el tajo.
const ATTACK_TICKS = 24;
// "Debilidad 10": el amplifier 0 es el nivel I, asi que el 10 es amplifier 9.
const WEAKNESS_AMPLIFIER = 9;
const WEAKNESS_EFFECT = "minecraft:weakness";

/* ================= ESTADO ================= */

const playerMode = new Map();      // playerId -> modo de tajo
const attacking = new Map();       // playerId -> { mode, endTick }
const heldType = new Map();        // playerId -> typeId que lleva en la mano
const weaknessBefore = new Map();  // playerId -> debilidad previa (o null)
const scriptedDamage = new Map();  // entityId -> tick del ultimo dano del script
let lastCycleTick = 0;            // tick del ultimo cambio de modo

/* ================= UTILIDADES ================= */

function getHeldItem(player) {
    try {
        return player.getComponent(EntityEquippableComponent.componentId)
                      ?.getEquipmentSlot(EquipmentSlot.Mainhand)?.getItem();
    } catch (_) {
        return undefined;
    }
}

function isSaber(item) {
    return !!item && !!SABER_DAMAGE[item.typeId];
}

function getMode(player) {
    let mode = playerMode.get(player.id);
    if (!mode) {
        mode = DEFAULT_MODE;
        playerMode.set(player.id, mode);
    }
    return mode;
}

function showMode(player) {
    const cfg = MODE_CONFIG[getMode(player)];
    try {
        player.onScreenDisplay.setActionBar(raw(
            { text: "§f" + cfg.arrow + " §7" },
            { translate: cfg.key },
        ));
    } catch (_) {}
}

function cycleMode(player) {
    // El motor puede avisar dos veces del mismo click derecho (use y use on),
    // asi que se ignora un cambio que llega en el mismo instante.
    const now = system.currentTick;
    if (now - lastCycleTick < 2) return getMode(player);
    lastCycleTick = now;

    const current = getMode(player);
    const index = MODES.indexOf(current);
    const next = MODES[(index + 1) % MODES.length];
    playerMode.set(player.id, next);
    showMode(player);
    return next;
}

/* ================= DEBILIDAD DEL TAJO ================= */

function applyAttackWeakness(player, ticks) {
    try {
        const previous = player.getEffect(WEAKNESS_EFFECT);
        weaknessBefore.set(
            player.id,
            previous ? { amplifier: previous.amplifier, duration: previous.duration } : null,
        );
        player.addEffect(WEAKNESS_EFFECT, ticks + 2, {
            amplifier: WEAKNESS_AMPLIFIER,
            showParticles: false,
        });
    } catch (_) {}
}

function clearAttackWeakness(player) {
    try {
        const previous = weaknessBefore.get(player.id);
        weaknessBefore.delete(player.id);
        if (previous) {
            // El jugador ya tenia debilidad: se le restaura la suya.
            player.addEffect(WEAKNESS_EFFECT, previous.duration, {
                amplifier: previous.amplifier,
            });
        } else {
            player.removeEffect(WEAKNESS_EFFECT);
        }
    } catch (_) {}
}

/* ================= TAJO ================= */

/**
 * Arranca el tajo del modo actual. Si ya hay un tajo en marcha se ignora:
 * solo se puede encadenar uno cuando el anterior ha terminado.
 */
function startAttack(player) {
    if (!player || player.typeId !== "minecraft:player" || !player.isValid) return;

    const item = getHeldItem(player);
    if (!isSaber(item)) return;

    const now = system.currentTick;
    const current = attacking.get(player.id);
    if (current && current.endTick > now) return;

    const mode = getMode(player);
    const cfg = MODE_CONFIG[mode];
    // Token unico: el final del tajo solo se ocupa de su propio ataque.
    const token = {};
    attacking.set(player.id, { mode, endTick: now + ATTACK_TICKS, token });

    // Animacion de tercera persona del tajo + sonido de barrido.
    try { player.playAnimation(cfg.anim, { blendTime: 0.05 }); } catch (_) {}
    try { player.dimension.playSound("item.trident.riptide_1", player.location); } catch (_) {}

    // Debilidad 10 sin particulas mientras dura el tajo.
    applyAttackWeakness(player, ATTACK_TICKS);

    // El dano sale en el fotograma de impacto de la animacion.
    system.runTimeout(() => {
        try { applySlashDamage(player, mode); } catch (_) {}
    }, cfg.impact);

    // Al acabar el tajo se libera el siguiente y se quita la debilidad.
    system.runTimeout(() => {
        const state = attacking.get(player.id);
        if (!state || state.token !== token) return;
        attacking.delete(player.id);
        clearAttackWeakness(player);
    }, ATTACK_TICKS);
}

/**
 * Aplica el dano del tajo en el momento del impacto.
 * El arco se calcula desde el jugador: hacia delante, con la anchura y la
 * altura del modo, y la hoja atraviesa a los enemigos que van detras.
 */
function applySlashDamage(player, mode) {
    const cfg = MODE_CONFIG[mode];

    const held = getHeldItem(player);
    if (!isSaber(held)) return;

    const base = SABER_DAMAGE[held.typeId];
    let damage = Math.max(1, base + cfg.delta);

    // Filo (Sharpness) suma su bonus: antes lo ponia el motor al golpear.
    try {
        const sharp = held.getComponent(ItemEnchantableComponent.componentId)
                          ?.getEnchantment("sharpness");
        if (sharp) damage += sharp.level * 1.25;
    } catch (_) {}

    const pos = player.location;
    const rot = player.getRotation();
    const yaw = (rot.y * Math.PI) / 180;
    const dirX = -Math.sin(yaw);
    const dirZ = Math.cos(yaw);

    let entities = [];
    try {
        entities = player.dimension.getEntities({
            location: pos,
            maxDistance: cfg.reach + 1,
            excludeFamilies: ["player"],
        });
    } catch (_) {}

    const hits = [];
    for (const entity of entities) {
        if (!entity || entity.id === player.id || !entity.isValid) continue;

        const dx = entity.location.x - pos.x;
        const dz = entity.location.z - pos.z;
        const dy = entity.location.y - pos.y;

        const forward = dx * dirX + dz * dirZ;              // distancia hacia delante
        if (forward <= 0 || forward > cfg.reach) continue;
        const lateral = Math.abs(dx * -dirZ + dz * dirX);   // desvio lateral
        if (lateral > cfg.arc) continue;
        if (dy < cfg.minY || dy > cfg.maxY) continue;

        hits.push({ entity, forward });
    }

    // Primero el mas cercano y luego los que quedan detras (penetracion).
    hits.sort((a, b) => a.forward - b.forward);
    const targets = hits.slice(0, cfg.pierce);

    for (const hit of targets) {
        try {
            // Se marca el tick para no confundir este dano con el del motor.
            scriptedDamage.set(hit.entity.id, system.currentTick);
            system.runTimeout(() => scriptedDamage.delete(hit.entity.id), 5);
            hit.entity.applyDamage(damage, { cause: "entityAttack", damagingEntity: player });
        } catch (_) {}
    }

    // Estela de la hoja en el punto de impacto.
    try {
        player.dimension.spawnParticle("udaw:headless_slash", {
            x: pos.x + dirX * 1.6,
            y: pos.y + 1.1,
            z: pos.z + dirZ * 1.6,
        });
    } catch (_) {}
}

/* ================= COMPONENTE DEL ITEM ================= */

try {
    system.beforeEvents.startup.subscribe((startupEvent) => {
        startupEvent.itemComponentRegistry.registerCustomComponent("udaw:sable", {
            // Click izquierdo: el motor ha golpeado a una entidad con el sable.
            onHitEntity(event) {
                try {
                    const player = event.attackingEntity;
                    if (!player || player.typeId !== "minecraft:player") return;
                    startAttack(player);
                } catch (_) {}
            },
            // Click derecho: cambiar de modo de tajo.
            onUse(event) {
                try {
                    const player = event.source;
                    if (!player || player.typeId !== "minecraft:player") return;
                    if (!isSaber(event.itemStack ?? getHeldItem(player))) return;
                    cycleMode(player);
                } catch (_) {}
            },
            // Click derecho sobre un bloque: tambien cambia de modo.
            onUseOn(event) {
                try {
                    const player = event.source;
                    if (!player || player.typeId !== "minecraft:player") return;
                    if (!isSaber(event.itemStack ?? getHeldItem(player))) return;
                    cycleMode(player);
                } catch (_) {}
            },
        });
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to system.startup: ${error}`);
}

/* ================= GOLPE CONTRA ENTIDADES (EVENTO GLOBAL) ================= */

/**
 * Red de seguridad del click izquierdo: el evento global de golpe a entidad
 * cubre el mismo caso que el componente del item. Si llegan los dos, el
 * segundo se ignora porque ya hay un tajo en marcha.
 */
try {
    world.afterEvents.entityHitEntity.subscribe((event) => {
        try {
            const player = event.damagingEntity;
            if (!player || player.typeId !== "minecraft:player") return;
            if (!isSaber(getHeldItem(player))) return;
            startAttack(player);
        } catch (_) {}
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityHitEntity: ${error}`);
}

/* ================= GOLPE CONTRA BLOQUES ================= */
/**
 * El motor solo avisa del click izquierdo cuando el golpe conecta con algo.
 * El evento de golpe contra bloque cubre el click en un bloque (y en el aire
 * no hay evento posible en la API 2.4.0).
 */
try {
    world.afterEvents.entityHitBlock.subscribe((event) => {
        try {
            const player = event.damagingEntity;
            if (!player || player.typeId !== "minecraft:player") return;
            if (!isSaber(getHeldItem(player))) return;
            startAttack(player);
        } catch (_) {}
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityHitBlock: ${error}`);
}

/* ================= EL DANO DEL MOTOR SE ANULA ================= */

/**
 * Con "minecraft:damage": 0 el motor aun aplica su golpe base (1 de dano)
 * en el impacto. Como el dano del sable lo decide el script, ese golpe base
 * se devuelve: el objetivo no pierde vida hasta el fotograma del tajo.
 */
try {
    world.afterEvents.entityHurt.subscribe((event) => {
        try {
            const source = event.damageSource;
            if (!source || source.cause !== "entityAttack") return;

            const attacker = source.damagingEntity;
            if (!attacker || attacker.typeId !== "minecraft:player") return;
            if (!isSaber(getHeldItem(attacker))) return;

            // Es el dano del propio script: no se toca.
            const tick = scriptedDamage.get(event.hurtEntity.id);
            if (tick !== undefined && tick >= system.currentTick - 1) return;

            // Solo el golpe base del motor (1); cualquier otra cosa se respeta.
            if (event.damage > 2) return;

            const health = event.hurtEntity.getComponent(EntityHealthComponent.componentId);
            if (!health) return;
            const max = health.effectiveMax ?? health.maxValue;
            health.setCurrentValue(Math.min(max, health.currentValue + event.damage));
        } catch (_) {}
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityHurt: ${error}`);
}

/* ================= ACTION BAR ================= */

/**
 * El action bar es compartido con otros mensajes del pack (barcos, canon,
 * caracol...), asi que aqui solo se escribe cuando cambia algo: al coger o
 * soltar el sable y al cambiar de modo.
 */
try {
    system.runInterval(() => {
        for (const player of world.getPlayers()) {
            const item = getHeldItem(player);
            const typeId = item?.typeId;
            const previous = heldType.get(player.id);
            if (previous === typeId) continue;

            heldType.set(player.id, typeId);
            if (isSaber(item)) {
                showMode(player);
            } else if (previous && SABER_DAMAGE[previous]) {
                // Se guardo el sable: el action bar vuelve a quedar libre.
                try { player.onScreenDisplay.setActionBar(""); } catch (_) {}
            }
        }
    }, 10);
} catch (error) {
    console.warn(`[event] Could not start the action bar interval: ${error}`);
}

// Refresco lento: si otro sistema del pack escribio en el action bar, el modo
// vuelve a verse sin tener que cambiar de modo.
try {
    system.runInterval(() => {
        for (const player of world.getPlayers()) {
            if (!isSaber(getHeldItem(player))) continue;
            showMode(player);
        }
    }, 40);
} catch (error) {
    console.warn(`[event] Could not start the action bar refresh interval: ${error}`);
}

/* ================= LIMPIEZA AL SALIR ================= */

try {
    world.afterEvents.playerLeave.subscribe((event) => {
        const id = event.playerId;
        playerMode.delete(id);
        attacking.delete(id);
        heldType.delete(id);
        weaknessBefore.delete(id);
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.playerLeave: ${error}`);
}
