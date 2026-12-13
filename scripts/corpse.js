// Cadaveres con ragdoll simulado.
//
// Cuando muere uno de los zombis del piloto, el zombi original se vuelve
// invisible (para ocultar la caida vanilla de 90 grados) y se spawnea una
// entity cadaver en el mismo sitio que reproduce una animacion de ragdoll
// con hold_on_last_frame. La variante de la caida se elige segun la
// direccion del golpe: si el atacante esta delante del zombi, cae hacia
// atras; si esta detras, hacia delante; los laterales reparten entre
// desplome de rodillas y giro.
//
// La variante NO se puede escribir desde script: Entity no expone
// mark_variant. Se pasa con un evento de entity que anade un component
// group con el componente minecraft:mark_variant, que es lo que luego lee
// query.mark_variant en el animation controller del Resource Pack.
//
// La entity cadaver se autodestruye a los 5 segundos via minecraft:timer
// (no depende de que el script siga vivo). Limite de 8 cadaveres vivos
// para que una oleada no llene el mundo de cuerpos.

import { world, system } from "@minecraft/server";

const CORPSE_MAP = new Map([
    ["udaw:zombiecomun", "udaw:corpse_zombiecomun"],
    ["udaw:zombie_cuirassier", "udaw:corpse_zombie_cuirassier"],
    ["udaw:zombierange", "udaw:corpse_zombierange"],
]);

const MAX_CORPSES = 8;
const DEATH_HIDING_TICKS = 40;

const activeCorpses = new Set();

// DIAGNOSTICO: una traza por tipo de zombi en el content log, para saber
// que ids mueren y cuales no entran en el piloto. Se puede quitar cuando
// el ragdoll este validado.
const reportedTypes = new Set();

function trace(typeId, message) {
    if (reportedTypes.has(typeId)) return;
    reportedTypes.add(typeId);
    console.warn(`[corpse] ${typeId}: ${message}`);
}

function randomVariant() {
    return 1 + Math.floor(Math.random() * 4);
}

// 1 = cae hacia atras, 2 = hacia delante, 3 = de rodillas, 4 = giro.
function pickVariant(dead, killer) {
    try {
        if (!killer || !killer.isValid) return randomVariant();
        const dx = killer.location.x - dead.location.x;
        const dz = killer.location.z - dead.location.z;
        const yaw = (dead.getRotation().y * Math.PI) / 180;
        const forwardX = -Math.sin(yaw);
        const forwardZ = Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = Math.sin(yaw);
        const dotForward = dx * forwardX + dz * forwardZ;
        const dotRight = dx * rightX + dz * rightZ;
        if (Math.abs(dotForward) >= Math.abs(dotRight)) {
            return dotForward > 0 ? 1 : 2;
        }
        return dotRight > 0 ? 3 : 4;
    } catch {
        return randomVariant();
    }
}

function purgeInvalidCorpses() {
    for (const corpse of activeCorpses) {
        if (!corpse.isValid) activeCorpses.delete(corpse);
    }
}

function applyVariant(corpse, variant) {
    try {
        corpse.triggerEvent("udaw:ragdoll_" + variant);
    } catch (error) {
        console.warn("[corpse] no se pudo aplicar la variante:", error);
        return;
    }

    // Comprobacion diferida: si el componente no llego a aplicarse se
    // avisa en el content log en lugar de fallar en silencio.
    system.runTimeout(() => {
        try {
            if (!corpse.isValid) return;
            const value = corpse.getComponent("minecraft:mark_variant")?.value;
            if (value !== variant) {
                console.warn(
                    "[corpse] mark_variant no aplicado: se leyo",
                    value,
                    "y se esperaba",
                    variant
                );
            }
        } catch {
            // sin lectura posible, no es un error
        }
    }, 2);
}

try {
    world.afterEvents.entityDie.subscribe((event) => {
        try {
            const dead = event.deadEntity;
            if (!dead || !dead.isValid) return;
            const corpseId = CORPSE_MAP.get(dead.typeId);
            if (!corpseId) {
                // DIAGNOSTICO: avisa de los zombis que mueren sin estar en
                // el piloto, para saber que ids hay que cubrir.
                if (dead.typeId.startsWith("udaw:") || dead.typeId === "minecraft:zombie") {
                    trace(dead.typeId, "muere pero no esta en el piloto de cadaveres");
                }
                return;
            }

            purgeInvalidCorpses();
            if (activeCorpses.size >= MAX_CORPSES) {
                trace(dead.typeId, "se omite por limite de cadaveres vivos");
                return;
            }

            // El cadaver no tiene gravedad: si murio cayendo flotaria en el
            // punto de spawn, asi que solo saltamos ese caso. isOnGround no
            // se usa porque el motor documenta que puede comportarse de
            // forma inesperada y nos dejaria sin cadaveres en muertes
            // normales.
            try {
                if (dead.isFalling) {
                    trace(dead.typeId, "muere en el aire, se omite");
                    return;
                }
            } catch {
                // sin dato, seguimos y creamos el cadaver
            }

            const location = dead.location;
            let yaw = 0;
            try {
                yaw = dead.getRotation().y;
            } catch {
                // sin rotacion disponible, el cadaver queda orientado al norte
            }
            const variant = pickVariant(dead, event.damageSource?.damagingEntity);

            const corpse = dead.dimension.spawnEntity(corpseId, location);
            trace(dead.typeId, `cadaver creado ${corpseId} variante ${variant}`);

            // Cada paso va a su try/catch: si alguno falla el cadaver ya
            // existe y sigue siendo mejor un cadaver incompleto que nada.
            applyVariant(corpse, variant);

            try {
                corpse.setRotation({ x: 0, y: yaw });
            } catch {
                // orientacion opcional
            }

            activeCorpses.add(corpse);

            // Oculta la caida vanilla del zombi mientras el cadaver hace el
            // ragdoll. Si el motor rechaza el efecto en una entity muriendo,
            // el cadaver se crea igual (peor caso: solape visual ~1s).
            try {
                dead.addEffect("invisibility", DEATH_HIDING_TICKS);
            } catch {
                // sin invisibilidad, no pasa nada
            }
        } catch (error) {
            console.warn("[corpse] error al crear cadaver:", error);
        }
    });
} catch (error) {
    console.warn("[corpse] no se pudo suscribir a entityDie:", error);
}
