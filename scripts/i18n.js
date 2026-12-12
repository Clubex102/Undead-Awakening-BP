/**
 * Sistema de traduccion centralizado para Undead Awakening.
 *
 * Todas las claves viven en el Resource Pack (texts/*.lang).
 * El juego las resuelve segun el idioma del jugador; si falta una clave,
 * Bedrock muestra la clave cruda, por eso los ficheros .lang deben mantener
 * paridad de claves entre si.
 *
 * Formato de placeholders: Bedrock usa %1$s, %2$s... (NO %%1%% de Java).
 */

/**
 * Convierte un argumento en un componente rawtext valido.
 * Los objetos se pasan tal cual (permite anidar traducciones).
 * @param {string|number|object} value
 * @returns {object}
 */
function toComponent(value) {
    if (value !== null && typeof value === "object") return value;
    return { text: String(value ?? "") };
}

/**
 * Construye el cuerpo de un rawtext con `translate` + `with`.
 * @param {string} key
 * @param {Array<object>} args
 * @returns {{translate: string, with?: Array<object>}}
 */
function translateComponent(key, args) {
    const component = { translate: key };
    // Bedrock acepta "with" vacio, pero omitirlo es mas seguro y compatible
    // con traducciones que no usan placeholders.
    if (args.length > 0) component.with = args.map(toComponent);
    return component;
}

/**
 * Devuelve un objeto rawtext listo para sendMessage / setActionBar /
 * setTitle. Cada argumento se inyecta como valor de placeholder.
 *
 * @param {string} key Clave de traduccion (p.ej. "udaw.raid.wave.normal")
 * @param {...(string|number|object)} args Valores para %1$s, %2$s...
 * @returns {{ rawtext: Array<object> }}
 */
export function t(key, ...args) {
    return {
        rawtext: [translateComponent(key, args)],
    };
}

/**
 * Igual que t() pero devuelve solo el objeto de translate (sin rawtext).
 * Util cuando el destino ya envuelve el mensaje en un rawtext propio.
 *
 * @param {string} key
 * @param {...(string|number|object)} args
 * @returns {{ translate: string, with?: Array<object> }}
 */
export function tr(key, ...args) {
    return translateComponent(key, args);
}

/**
 * Construye un rawtext combinando varios fragmentos (textos y traducciones).
 *
 * @param {...(string|object)} parts
 * @returns {{ rawtext: Array<object> }}
 */
export function raw(...parts) {
    return {
        rawtext: parts.map((part) =>
            typeof part === "string" ? { text: part } : part,
        ),
    };
}
