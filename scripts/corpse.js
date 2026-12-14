// Cadaveres con ragdoll simulado.
//
// Cuando muere uno de los zombis del piloto, el zombi original se vuelve
// invisible (para tapar la caida vanilla de 90 grados) y se spawnea una
// entity cadaver en el mismo sitio que reproduce una animacion de desplome
// con hold_on_last_frame.
//
// No hay motor de fisicas: la capa de fisicas es animacion pura (Molang).
// Este script solo hace tres cosas:
//
//   1. Copia la velocidad horizontal del zombi al cadaver. Esa velocidad es
//      el empujon del arma, asi que el cadaver sale despedido exactamente
//      hacia donde el zombi iba, y conserva la orientacion que tenia al
//      morir.
//   2. Actualiza cada tick el rozamiento (para que se frene solo), el giro
//      lento mientras desliza y tres entity properties que el Resource Pack
//      lee con q.property(...):
//        udaw:corpse_flap       velocidad actual normalizada (0..1)
//        udaw:corpse_dir        +1 si el empujon va hacia delante del zombi,
//                               -1 si va hacia atras, 0 si no hay empujon
//        udaw:corpse_yaw_speed  giro actual en grados por segundo
//   3. Esconde el cadaver del mundo (barrido de bloques) para que no flote
//      si el zombi muere en el aire.
//
// El cadaver se autodestruye a los 5 segundos via minecraft:timer (no depende
// de que el script siga vivo). Limite de 8 cadaveres vivos para que una
// oleada no llene el mundo de cuerpos.

import { world, system } from "@minecraft/server";

const CORPSE_MAP = new Map([
    ["udaw:zombiecomun", "udaw:corpse_zombiecomun"],
    ["udaw:zombie_cuirassier", "udaw:corpse_zombie_cuirassier"],
    ["udaw:zombierange", "udaw:corpse_zombierange"],
]);

const MAX_CORPSES = 8;
const DEATH_HIDING_TICKS = 40;
const GROUND_SCAN = 8;

// --- fisicas del cadaver -------------------------------------------------
// Duracion del deslizamiento (30 ticks = 1.5 s).
const SLIDE_TICKS = 30;
// Rozamiento por tick: la velocidad se multiplica por este valor cada tick.
const SLIDE_DAMPING = 0.82;
// Velocidad maxima del cadaver en bloques por tick (limite de seguridad).
const MAX_SLIDE_SPEED = 0.6;
// Velocidad a la que el "flap" (la inclinacion del torso y el arrastre de
// las extremidades) llega a 1. Con 0.3 un empujon normal ya da la respuesta
// completa; con 0.6 los conservatism se quedaban en la mitad.
const FLAP_REFERENCE = 0.3;
// Giro lento mientras desliza, en grados por tick.
const SPIN_MIN_DEG = 1.5;
const SPIN_MAX_DEG = 4.5;
const TICKS_PER_SECOND = 20;
// Por debajo de esta velocidad no hay empujon real que conservar.
const MIN_PUSH_SPEED = 0.02;

const PROP_FLAP = "udaw:corpse_flap";
const PROP_DIR = "udaw:corpse_dir";
const PROP_TILT = "udaw:corpse_tilt";
const PROP_YAW_SPEED = "udaw:corpse_yaw_speed";

// Cadaveres con fisicas activas: entity -> { ticks, dir, spin, vx, vz, ... }.
const activeCorpses = new Map();

// Marca una sola vez que el motor no integra la velocidad del cadaver y
// que el movimiento se esta haciendo a mano.
let reportedManualMode = false;

// DIAGNOSTICO: una traza por tipo de zombi en el content log, para saber
// que ids mueren y cuales no entran en el piloto. Se puede quitar cuando
// el ragdoll este validado.
const reportedTypes = new Set();

function trace(typeId, message) {
    if (reportedTypes.has(typeId)) return;
    reportedTypes.add(typeId);
    console.warn(`[corpse] ${typeId}: ${message}`);
}

function setProperty(entity, id, value) {
    try {
        entity.setProperty(id, value);
    } catch {
        // la entity puede haberse invalidado entre tick y tick
    }
}

function purgeInvalidCorpses() {
    for (const corpse of activeCorpses.keys()) {
        if (!corpse.isValid) activeCorpses.delete(corpse);
    }
}

// El cadaver no tiene gravedad, asi que hay que colocarlo en el suelo:
// si el zombi muere en el aire (por ejemplo recien invocado) el cadaver
// se queda flotando en el punto de muerte.
function groundLocation(dimension, location) {
    try {
        const x = Math.floor(location.x);
        const z = Math.floor(location.z);
        for (let dy = 0; dy <= GROUND_SCAN; dy++) {
            const y = Math.floor(location.y) - dy;
            const block = dimension.getBlock({ x, y, z });
            if (block && !block.isAir) {
                return { x: location.x, y: y + 1.05, z: location.z };
            }
        }
    } catch {
        // sin lectura de bloques, se usa la posicion de muerte
    }
    return location;
}

// El cadaver no tiene colision (para no quedarse enganchado con el zombi
// muerto ni con el jugador), asi que el script comprueba el suelo y las
// paredes antes de dejarlo avanzar: si delante hay un bloque o si se acaba
// el suelo, el cadaver se frena en el borde.
function slideBlocked(dimension, position, vx, vz) {
    try {
        const x = Math.floor(position.x + vx);
        const z = Math.floor(position.z + vz);
        const y = Math.floor(position.y);
        const front = dimension.getBlock({ x, y, z });
        if (front && !front.isAir && !front.isLiquid) return true;
        const floor = dimension.getBlock({ x, y: y - 1, z });
        if (!floor || floor.isAir) return true;
        return false;
    } catch {
        return false;
    }
}

function stopCorpse(corpse) {
    try {
        corpse.clearVelocity();
    } catch {
        // sin velocidad no hay nada que parar
    }
    setProperty(corpse, PROP_FLAP, 0);
    // La direccion NO se pone a 0: las extremidades se relajan poco a poco
    // hacia la pose final y necesitan conservar el signo para settles bien.
    setProperty(corpse, PROP_YAW_SPEED, 0);
}

// Bucle de fisicas: rozamiento, giro lento y escritura de las properties
// que lee la animacion.
//
// El cadaver no tiene componente de movimiento, asi que no se presupone que
// el motor integre su velocidad: se comprueba. Si el motor mueve el cadaver
// se usa applyImpulse (la velocidad es real y la hereda el motor); si no se
// mueve, el script lo desplaza a mano con setLocation.
function updateCorpses() {
    for (const [corpse, state] of activeCorpses) {
        if (!corpse.isValid) {
            activeCorpses.delete(corpse);
            continue;
        }

        let location;
        try {
            location = corpse.location;
        } catch {
            activeCorpses.delete(corpse);
            continue;
        }

        state.ticks++;
        const speed = Math.hypot(state.vx, state.vz);
        if (state.ticks > SLIDE_TICKS || speed < 0.01) {
            stopCorpse(corpse);
            activeCorpses.delete(corpse);
            continue;
        }

        // Rozamiento: la velocidad se va apagando sola.
        state.vx *= SLIDE_DAMPING;
        state.vz *= SLIDE_DAMPING;

        if (slideBlocked(corpse.dimension, location, state.vx, state.vz)) {
            stopCorpse(corpse);
            activeCorpses.delete(corpse);
            continue;
        }

        if (state.manual) {
            // Modo manual: el script mueve el cadaver.
            try {
                corpse.setLocation({
                    x: location.x + state.vx,
                    y: location.y,
                    z: location.z + state.vz,
                });
            } catch {
                // si no se puede mover, el cadaver se queda aqui
            }
        } else {
            // Modo motor: se le aplica la velocidad y se comprueba si el
            // motor la integra. Si el cadaver no se mueve, se pasa a manual.
            try {
                corpse.clearVelocity();
                corpse.applyImpulse({ x: state.vx, y: 0, z: state.vz });
            } catch {
                state.manual = true;
            }
            const moved = Math.hypot(
                location.x - state.lastX,
                location.z - state.lastZ
            );
            if (moved < 0.002 && Math.hypot(state.vx, state.vz) > 0.01) {
                state.stuckTicks++;
                if (state.stuckTicks >= 2) {
                    state.manual = true;
                    if (!reportedManualMode) {
                        reportedManualMode = true;
                        console.warn(
                            "[corpse] el motor no integra la velocidad del cadaver: movimiento manual"
                        );
                    }
                    try {
                        corpse.clearVelocity();
                    } catch {
                        // nada que limpiar
                    }
                }
            } else {
                state.stuckTicks = 0;
            }
        }

        try {
            location = corpse.location;
        } catch {
            activeCorpses.delete(corpse);
            continue;
        }
        state.lastX = location.x;
        state.lastZ = location.z;

        // Giro lento mientras desliza: el cuerpo rota y los miembros se
        // balancean (es lo que lee la capa animation.corpse.rotate).
        const ratio = Math.min(1, Math.hypot(state.vx, state.vz) / FLAP_REFERENCE);
        const spin = state.spin * (SPIN_MIN_DEG + (SPIN_MAX_DEG - SPIN_MIN_DEG) * ratio);
        try {
            const yaw = corpse.getRotation().y;
            corpse.setRotation({ x: 0, y: yaw + spin });
        } catch {
            // orientacion opcional
        }

        setProperty(corpse, PROP_FLAP, ratio);
        setProperty(corpse, PROP_DIR, state.dir);
        setProperty(corpse, PROP_YAW_SPEED, spin * TICKS_PER_SECOND);
    }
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

            const location = groundLocation(dead.dimension, dead.location);
            let yaw = 0;
            try {
                yaw = dead.getRotation().y;
            } catch {
                // sin rotacion disponible, el cadaver queda orientado al norte
            }

            const corpse = dead.dimension.spawnEntity(corpseId, location);

            // El cadaver conserva la orientacion que tenia el zombi.
            try {
                corpse.setRotation({ x: 0, y: yaw });
            } catch {
                // orientacion opcional
            }

            // Velocidad del zombi al morir: incluye el empujon del arma.
            let vx = 0;
            let vz = 0;
            try {
                const velocity = dead.getVelocity();
                vx = velocity.x;
                vz = velocity.z;
            } catch {
                // sin velocidad, el cadaver se queda donde cayo
            }
            let speed = Math.hypot(vx, vz);
            if (speed > MAX_SLIDE_SPEED) {
                const scale = MAX_SLIDE_SPEED / speed;
                vx *= scale;
                vz *= scale;
                speed = MAX_SLIDE_SPEED;
            }

            // Direccion del empujon respecto a la orientacion del zombi:
            // +1 si lo empujaron hacia delante, -1 si lo empujaron hacia atras.
            let dir = 0;
            if (speed > MIN_PUSH_SPEED) {
                const radians = (yaw * Math.PI) / 180;
                const forwardX = -Math.sin(radians);
                const forwardZ = Math.cos(radians);
                dir = vx * forwardX + vz * forwardZ >= 0 ? 1 : -1;
            }

            activeCorpses.set(corpse, {
                ticks: 0,
                dir,
                spin: Math.random() < 0.5 ? -1 : 1,
                vx,
                vz,
                manual: false,
                stuckTicks: 0,
                lastX: location.x,
                lastZ: location.z,
            });

            // Inclinacion aleatoria de la pose final: cada cadaver queda
            // tumbado en un punto ligeramente distinto (cabeza girada, brazos
            // con distinta apertura, cuerpo algo ladeado).
            setProperty(corpse, PROP_TILT, Math.random() * 2 - 1);

            trace(
                dead.typeId,
                `cadaver creado ${corpseId} empuje ${speed.toFixed(2)} dir ${dir}`
            );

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

system.runInterval(updateCorpses, 1);
