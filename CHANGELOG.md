# Changelog

Todas las versiones relevantes de Undead Awakening.

## [4.5.0] - 2026-12-12

### Localización completa
- Nuevo helper de traducciones `scripts/i18n.js` (`t`, `tr`, `raw`) que enruta **todo** el texto en juego a las claves del Resource Pack.
- Todos los textos visibles de los scripts han dejado de estar escritos a mano: raids, cañones, barcos, jinete sin cabeza, espantapájaros, armas, infección, cuerno de batalla y caracol.
- Se han añadido 5 idiomas completos en `texts/` del Resource Pack: `en_US`, `es_ES`, `es_MX`, `pt_BR` y `pt_PT`.
  - `es_ES` es la traducción base; `es_MX`, `pt_BR` y `pt_PT` son adaptaciones regionales, no copias.
  - Los 5 ficheros `.lang` mantienen el mismo conjunto de claves (Bedrock no hace *fallback* a `en_US`).
- Los placeholders usan la sintaxis nativa de Bedrock (`%1$s`, `%2$s`) en lugar de la de Java (`%%1%%`).
- Nuevo validador `tools/validate-translations.mjs`: comprueba claves usadas sin traducir, paridad de claves entre idiomas, paridad de placeholders, duplicados y coherencia de `languages.json`.

### Correcciones
- **Carga del pack**: `scripts/entities/headless_rider.js` importaba un símbolo inexistente desde `i18n.js`, lo que abortaba el grafo de módulos y dejaba sin ejecutar el sistema de raids, el espantapájaros, los barcos y el caracol.
- **Cañón de mano (modo aceite)**: la recarga ya no se queda sin sonido. El estado de recarga pasa a indexarse por jugador **y** sonido, de modo que el modo normal y el de aceite no se bloquean entre sí, y el modo aceite usa su propio sonido (`reload4`).
- **Caracol**: el diálogo (15 frases de historia, humor y referencias) ahora aparece al **interactuar con el bloque** colocado, no al usar el item que lo coloca. El nombre del item también está localizado.
- **Entidades**: se corrigen los esquemas JSON inválidos en `zombie_boarder`, `ship_deck`, `fish_link`, `cannon`, `spawner` y `pillager_crew`.
- **Recetas**: se corrige el bloque `unlock` mal formado en 8 recetas (armaduras de cobre, hierro y diamante, placa pesada y fragmento de placa).
- **Sonidos**: se consolida la definición de sonidos en `sounds/sound_definitions.json` y `sounds/entity_sounds.json`, y se elimina el `sounds.json` obsoleto de la raíz que mezclaba dos formatos incompatibles.

### Mantenimiento
- `entities/TEST/` (scripts de referencia sin uso) se traslada a `tools/reference/TEST/` para que Minecraft no los interprete como entidades.
- Versión de los manifiestos actualizada a `4.5.0` (Behavior Pack y Resource Pack).

[4.5.0]: https://github.com/Clubex102/Undead-Awakening-BP/releases/tag/v4.5.0
