import { system, world } from "@minecraft/server";

const SNAIL_BLOCK = "udaw:snail_block";
const SNAIL_FACTS = [
    // Historia del mundo
    "udaw.snail.lore.1", "udaw.snail.lore.2", "udaw.snail.lore.3", "udaw.snail.lore.4", "udaw.snail.lore.5",
    "udaw.snail.lore.6", "udaw.snail.lore.7", "udaw.snail.lore.8", "udaw.snail.lore.9", "udaw.snail.lore.10",
    // Humor
    "udaw.snail.humor.1", "udaw.snail.humor.2", "udaw.snail.humor.3", "udaw.snail.humor.4", "udaw.snail.humor.5",
    "udaw.snail.humor.6", "udaw.snail.humor.7", "udaw.snail.humor.8", "udaw.snail.humor.9", "udaw.snail.humor.10",
    // Referencias a otros addons
    "udaw.snail.ref.1", "udaw.snail.ref.2", "udaw.snail.ref.3", "udaw.snail.ref.4", "udaw.snail.ref.5",
    "udaw.snail.ref.6", "udaw.snail.ref.7", "udaw.snail.ref.8", "udaw.snail.ref.9", "udaw.snail.ref.10",
    // Consejos de supervivencia
    "udaw.snail.tips.1", "udaw.snail.tips.2", "udaw.snail.tips.3", "udaw.snail.tips.4", "udaw.snail.tips.5",
    // Sobre sí mismo
    "udaw.snail.self.1", "udaw.snail.self.2", "udaw.snail.self.3", "udaw.snail.self.4", "udaw.snail.self.5",
];

const snailCooldowns = new Map();

/**
 * Muestra un dato aleatorio del caracol.
 * @param {Player} player  Quien interactua con el caracol.
 * @param {Vector3} [at]   Posicion donde salen las particulas. Si se omite,
 *                          se usa la posicion del jugador.
 */
function useSnail(player, at) {
    if (player.typeId !== "minecraft:player") return;

    const currentTick = system.currentTick;
    const lastInteract = snailCooldowns.get(player.id);
    if (lastInteract !== undefined && currentTick - lastInteract < 40) return;
    snailCooldowns.set(player.id, currentTick);

    const randomKey = SNAIL_FACTS[Math.floor(Math.random() * SNAIL_FACTS.length)];
    player.sendMessage({ translate: randomKey });

    const center = at ?? {
        x: player.location.x,
        y: player.location.y + 1,
        z: player.location.z,
    };

    try {
        player.dimension.spawnParticle("minecraft:enchanting_table_particle", center);
    } catch (error) {
        console.warn(`[snail] Could not spawn enchanting particle: ${error}`);
    }

    try {
        player.dimension.spawnParticle("minecraft:bubble_pop_particle", center);
    } catch (error) {
        console.warn(`[snail] Could not spawn bubble particle: ${error}`);
    }

    try {
        player.dimension.playSound("random.orb", center, { volume: 1.0, pitch: 0.8 });
    } catch (error) {
        console.warn(`[snail] Could not play interaction sound: ${error}`);
    }
}

try {
    system.beforeEvents.startup.subscribe((event) => {
        // El dialogo vive en el BLOQUE: el item colocador solo coloca, no habla.
        try {
            event.blockComponentRegistry.registerCustomComponent(SNAIL_BLOCK, {
                onPlayerInteract(event) {
                    if (!event.player) return;
                    const loc = event.block.location;
                    useSnail(event.player, { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 });
                },
            });
        } catch (error) {
            console.warn(`[snail] Could not register block component: ${error}`);
        }
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to system.startup: ${error}`);
}

// Red de seguridad: world.beforeEvents.playerInteractWithBlock se dispara
// siempre que el jugador interactua con el bloque, independientemente de lo
// que lleve en la mano (mientras onPlayerInteract del componente puede
// consumirse si el item en mano intercepta la interaccion). El cooldown de
// useSnail evita que las dos vias se pisen.
try {
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
        try {
            const block = event.block;
            if (!block || block.typeId !== SNAIL_BLOCK) return;
            const player = event.player;
            if (!player) return;
            const loc = block.location;
            useSnail(player, { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 });
        } catch (error) {
            console.warn(`[snail] Could not handle block interact: ${error}`);
        }
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.playerInteractWithBlock: ${error}`);
}

try {
    world.afterEvents.playerLeave.subscribe(({ playerId }) => snailCooldowns.delete(playerId));
} catch (error) {
    console.warn(`[snail] Could not subscribe to playerLeave: ${error}`);
}
