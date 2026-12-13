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
// La entity cadaver se autodestruye a los 5 segundos via minecraft:timer
// (no depende de que el script siga vivo). Limite de 8 cadaveres vivos
// para que una oleada no llene el mundo de cuerpos.

import { world } from "@minecraft/server";

const CORPSE_MAP = new Map([
    ["udaw:zombiecomun", "udaw:corpse_zombiecomun"],
    ["udaw:zombie_cuirassier", "udaw:corpse_zombie_cuirassier"],
    ["udaw:zombierange", "udaw:corpse_zombierange"],
]);

const MAX_CORPSES = 8;
const DEATH_HIDING_TICKS = 40;

const activeCorpses = new Set();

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

try {
    world.afterEvents.entityDie.subscribe((event) => {
        try {
            const dead = event.deadEntity;
            if (!dead || !dead.isValid) return;
            const corpseId = CORPSE_MAP.get(dead.typeId);
            if (!corpseId) return;

            purgeInvalidCorpses();
            if (activeCorpses.size >= MAX_CORPSES) return;

            // Si murio en el aire dejamos la muerte vanilla: el cadaver no
            // tiene gravedad y flotaria en el punto de spawn.
            if (!dead.isOnGround) return;

            const location = dead.location;
            const yaw = dead.getRotation().y;
            const variant = pickVariant(dead, event.damageSource?.damagingEntity);

            const corpse = dead.dimension.spawnEntity(corpseId, location);
            corpse.setRotation({ x: 0, y: yaw });
            corpse.markVariant = variant;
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
