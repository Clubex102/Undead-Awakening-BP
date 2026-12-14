# Changelog

Todas las versiones relevantes de Undead Awakening.

## [4.6.0] - 2026-12-12

### Ragdoll de muerte (piloto)
- Nuevo script `scripts/corpse.js`: al morir un zombi del piloto se spawnea una **entity cadáver** que reproduce una animación de colapso (ragdoll simulado, sin física real).
- Piloto limitado a 3 zombis: `udaw:zombiecomun`, `udaw:zombie_cuirassier` y `udaw:zombierange`.
- **Físicas simuladas estilo Conflict Honor**: el cadáver hereda la **velocidad y la dirección** del zombi al morir (el empujón del arma), se frena con rozamiento durante ~1.5 s y gira despacio mientras se desliza.
  - Sin motor de física: toda la capa es Molang. El script sólo escribe tres *entity properties* (`udaw:corpse_flap`, `udaw:corpse_dir`, `udaw:corpse_yaw_speed`) que el Resource Pack lee con `q.property(...)`.
  - El cadáver se frena también en paredes y en bordes de suelo, para no atravesar el mundo.
  - La velocidad normalizada usa **0.3 bloques/tick** como referencia (antes 0.6): con 0.6 un empujón normal solo daba la mitad de la respuesta de las capas físicas.
  - La dirección del empujón se conserva al frenar el cadáver, para que las extremidades se relajen en la orientación correcta.
- La pose en la que queda el cadáver **varía aleatoriamente en cada muerte** (`udaw:corpse_tilt`), sin variantes discretas de animación: cada uno se tumba en un punto ligeramente distinto.
- El zombi original se vuelve invisible ~2s para ocultar la caída vanilla mientras el cadáver se desploma.
- Los cadáveres no se pueden empujar ni dañar, no tienen gravedad ni colisión, y se autodestruyen a los 5 segundos (`minecraft:timer`).
- Límite de **8 cadáveres vivos** simultáneos para que una oleada no llene el mundo de cuerpos.
- **El loot y la XP no cambian**: la entity cadáver es puramente visual.
- Nuevas entities: `entities/corpse_zombiecomun.json`, `entities/corpse_zombie_cuirassier.json`, `entities/corpse_zombierange.json`.

### Mantenimiento
- Versión de los manifiestos actualizada a `4.6.0` (Behavior Pack y Resource Pack).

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
- **Carga del pack**: `scripts/raid_zombies.js` se suscribía a `world.afterEvents.scriptEventReceive`, pero ese evento vive en `system.afterEvents`. El `TypeError` al suscribirse abortaba el plugin principal entero y, con él, **todos** los módulos importados después: el caracol nunca registraba su componente de bloque (`Component 'udaw:snail_block' was not registered in script but used on a block`).
- **Robustez**: todas las suscripciones de eventos de nivel superior del pack están ahora protegidas con `try/catch`, de modo que un fallo puntual al suscribir no pueda volver a desactivar sistemas ajenos en silencio.
- **Cañón de mano (modo aceite)**: la recarga ya no se queda sin sonido. El estado de recarga pasa a indexarse por jugador **y** sonido, de modo que el modo normal y el de aceite no se bloquean entre sí, y el modo aceite usa su propio sonido (`reload4`).
- **Caracol**: el diálogo (15 frases de historia, humor y referencias) ahora aparece al **interactuar con el bloque** colocado, no al usar el item que lo coloca. El nombre del item también está localizado.
  - El diálogo se dispara tanto por el componente de bloque (`onPlayerInteract`) como por `world.beforeEvents.playerInteractWithBlock`, de forma que funciona con cualquier item en la mano y no depende de un único mecanismo.
  - El repertorio crece de 15 a **40 líneas** en 5 categorías: `lore` (historia del mundo), `humor`, `ref` (referencias a otros addons), `tips` (consejos de supervivencia) y `self` (el caracol hablando de sí mismo).
- **Entidades**: se corrigen los esquemas JSON inválidos en `zombie_boarder`, `ship_deck`, `fish_link`, `cannon`, `spawner` y `pillager_crew`.
  - `fish_link`: `minecraft:pushable_by_entity` no admite `min_distance`/`max_distance`; se usan los booleanos `is_pushable`, `pushable_by_player` y `pushable_by_entity`.
- **Recetas**: se corrige el bloque `unlock` mal formado en 8 recetas (armaduras de cobre, hierro y diamante, placa pesada y fragmento de placa).
- **Sonidos**: se consolida la definición de sonidos en `sounds/sound_definitions.json` y `sounds/entity_sounds.json`, y se elimina el `sounds.json` obsoleto de la raíz que mezclaba dos formatos incompatibles.

### Mantenimiento
- `entities/TEST/` (scripts de referencia sin uso) se traslada a `tools/reference/TEST/` para que Minecraft no los interprete como entidades.
- Versión de los manifiestos actualizada a `4.5.0` (Behavior Pack y Resource Pack).

[4.6.0]: https://github.com/Clubex102/Undead-Awakening-BP/releases/tag/v4.6.0
[4.5.0]: https://github.com/Clubex102/Undead-Awakening-BP/releases/tag/v4.5.0
