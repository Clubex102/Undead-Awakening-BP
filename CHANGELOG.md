# Changelog

Todas las versiones relevantes de Undead Awakening.

## [4.6.0] - 2026-12-12

### Ragdoll de muerte
- Nuevo script `scripts/corpse.js`: al morir un zombi **se convierte en una entity cadáver** que reproduce una animación de colapso (ragdoll simulado, sin motor de física).
- El ragdoll se aplica a **los 15 zombis** del pack (family `zombie`). Los 3 primeros (`udaw:zombiecomun`, `udaw:zombie_cuirassier` y `udaw:zombierange`) validaron el sistema y los 12 restantes se han añadido después:
  - `udaw:zombieminer`, `udaw:zombie_lance`, `udaw:zombie_igniter`, `udaw:zombie_shovel`, `udaw:zombiewc`, `udaw:zombie_fisher`, `udaw:zombie_boarder`, `udaw:plzombie`, `udaw:pillagerzombie`, `udaw:vindicatorzombie`, `udaw:evocatorzombie` y `udaw:zombietnt`.
  - Quedan fuera a propósito `udaw:zombie_villager_v2` (no es de la family `zombie` y su evento `villager_converted` lo transforma en aldeano: un cadáver rompería esa mecánica) y cualquier otra mob del pack.
- **El zombi se transforma en el cadáver en el sitio** (`minecraft:on_death` + `minecraft:transformation`), igual que el aldeano que se convierte en aldeano zombi. Al sustituir la entidad durante la fase de "dying" se cancelan la caída vanilla de 90 grados y el humo de la muerte.
  - La muerte sigue siendo real: el motor da el **loot y la XP exactamente igual** que antes.
  - Si el motor no llegara a aplicar la transformación, el script crea el cadáver a mano tras unas décimas (reserva).
- **Física nativa del motor** (como los cubos de azufre): el cadáver tiene `minecraft:physics` con colisión y gravedad, `minecraft:collision_box`, `minecraft:pushable_by_entity` y `minecraft:pushable_by_block`. El motor integra el impulso, frena solo, choca con las paredes y se puede empujar; el corpse cae al suelo desde donde muere el zombi.
  - Sin `minecraft:knockback_resistance`: el empujón se nota completo (antes la resistencia lo amortiguaba).
- **Físicas simuladas estilo Conflict Honor**: el cadáver hereda la **velocidad y la dirección** del zombi al morir (el empujón del arma), se frena con rozamiento durante ~1.5 s y gira despacio mientras se desliza.
  - **Impulso base garantizado**: al entrar en estado "dying" el motor reinicia la velocidad del zombi a 0, así que el cadáver no podía depender solo del empujón. Ahora sale siempre disparado con un **impulso base de 0.35 bloques/tick** (~7 bloques/s, casi 2 bloques de recorrido): si hay empujón real se respeta su dirección y su magnitud (con ese mínimo), y si no lo hay, el corpse sale **hacia atrás**, como un zombi que recibe un disparo de frente.
  - Sin motor de física en la capa visual: toda la capa es Molang. El script sólo escribe tres *entity properties* (`udaw:corpse_flap`, `udaw:corpse_dir`, `udaw:corpse_yaw_speed`) que el Resource Pack lee con `q.property(...)`.
  - La velocidad normalizada usa **0.3 bloques/tick** como referencia (antes 0.6): con 0.6 un empujón normal solo daba la mitad de la respuesta de las capas físicas.
  - La dirección del empujón se conserva al frenar el cadáver, para que las extremidades se relajen en la orientación correcta.
- La pose en la que queda el cadáver **varía aleatoriamente en cada muerte** (`udaw:corpse_tilt`): cada uno se tumba en un punto ligeramente distinto.
- **9 variantes de caída** elegidas al azar en cada muerte (`udaw:corpse_variant`, 1..9): de espaldas, de frente, de lado izquierdo/derecho, de espaldas con giro, enrollado hacia delante, apoyado de lado y caída de bruces lenta. El Resource Pack elige la animación con entradas condicionales en `scripts.animate` según la property; si la property no llegara, se usa `fall_back`.
- Los cadáveres no se pueden dañar y se autodestruyen a los **15 segundos** (`minecraft:timer`).
- Límite de **16 cadáveres vivos** simultáneos para que una oleada no llene el mundo de cuerpos.
- **El loot y la XP no cambian**: la entity cadáver es puramente visual.
- Nuevas entities: `entities/corpse_zombiecomun.json`, `entities/corpse_zombie_cuirassier.json`, `entities/corpse_zombierange.json`, `entities/corpse_zombieminer.json`, `entities/corpse_zombie_lance.json`, `entities/corpse_zombie_igniter.json`, `entities/corpse_zombie_shovel.json`, `entities/corpse_zombiewc.json`, `entities/corpse_zombie_fisher.json`, `entities/corpse_zombie_boarder.json`, `entities/corpse_plzombie.json`, `entities/corpse_pillagerzombie.json`, `entities/corpse_vindicatorzombie.json`, `entities/corpse_evocatorzombie.json` y `entities/corpse_zombietnt.json`.

### Asedio e infeccion: escalada de verdad
- **El asedio escala por TIPO, no por cantidad**: el numero de zombis de cada oleada no cambia, pero su mezcla si. Antes las cinco oleadas normales usaban la misma bolsa al azar (7/10 comun, 1/10 arquero, 2/10 lanza) asi que la oleada 5 era una copia de la 1; ahora cada oleada introduce un tipo nuevo y sube la proporcion de los mas peligrosos.
  - Modo normal: O1 solo comun; O2 mete arquero y minero; O3 mete lanza y *wc*; O4 mete plzombie, pala y los 5 elites; O5 sube plzombie e igniter y cierra con 2 coraceros y la caballeria.
  - Modo *death*: la 1 es comun y arquero, la 2 mete lanza y *wc*, la 3 mete plzombie y pala, la 4 y la 5 suben la elite, y la 6 sigue siendo la oleada final de 26 elites.
  - El reparto se hace con una tabla de composicion por oleada (`NORMAL_INFANTRY_MIX`, `NORMAL_SPECIALIST_MIX`, `DEATH_INFANTRY_MIX`, `DEATH_SPECIALIST_MIX`) que se escala con el numero de jugadores sin que se pierda ni un zombi del total.
- **Descanso entre oleadas de 30 s a 20 s** (`WAVE_REST_TICKS`), con la cuenta atras ajustada a `[20, 10, 5, 4, 3, 2, 1]` y los textos "Proxima oleada en 20 s" en los 5 idiomas.
- **`doMobSpawning` por dimension**: el gamerule se desactiva y se restaura **siempre en la dimension donde ocurre el asedio** (`Dimension.runCommand`). Antes se restauraba en la dimension del jugador que anunciaba o del primero de la lista: si alguien cruzaba de dimension a mitad de asedio, esa dimension se quedaba **para siempre** sin spawns.
- **El botin se reparte entre los participantes**: cuenta como participante quien inicio el asedio y quien golpeo a un zombi de la horda (tag `udaw_raid_zombie`, directamente o con un proyectil). Cada uno recibe el botin completo (hierro, manzanas doradas, diamantes, XP, toterms) y la reparacion de su armadura; el bonus de supervivencia ("inmortal"/"guerra") y el "alma" del modo *death* son para los que no cayeron.

### Infeccion: los debuffs escalan de verdad
- La infeccion se divide en **7 tramos** con efectos cada vez mas duros, en vez de los 5 anteriores (donde los tramos 41-60 y 61-80 eran exactamente lo mismo y la nausea de 81 duraba 5 s):
  - 0-20 limpio; 21-40 lentitud I; 41-60 lentitud I + debilidad I; 61-80 lentitud II + debilidad I + fatiga minera I; 81-90 lentitud II + debilidad II + fatiga minera I + hambre II + nausea permanente; 91-99 lentitud III + debilidad II + fatiga minera II + hambre III + nausea + ceguera; 100 todo lo anterior + wither.
- **La infeccion nunca es una muerte**: los efectos se recalculan en cada cambio de valor, asi que al curarse (comida) el jugador se queda solo con los efectos de su nivel actual. El wither del tramo 100 es el unico con dano y se corta comiendo.
- **Aviso sonoro al cambiar de tramo** (un solo sonido, sin mensajes en el chat) para que se note que el cuerpo ha cambiado.

### Mantenimiento
- Versión de los manifiestos actualizada a `4.6.0` (Behavior Pack y Resource Pack).
- **Corrección del cadaver congelado**: el impulso de la muerte se aplicaba al corpse, pero su velocidad no se guardaba en el estado del bucle, así que el script frenaba el cadáver en el primer tick (`clearVelocity()`), que además borraba la velocidad vertical: el corpse se quedaba clavado en el sitio y no caía por gravedad. Ahora la velocidad de la muerte se guarda y el frenado solo afecta a la componente horizontal.
- El cadaver recibe `minecraft:movement` (0.1) para que el motor le aplique rozamiento al suelo, igual que a los cubos: al empujarlo se frena solo.
- Nuevo diagnóstico en el content log: tres muestras de velocidad por cadaver (`tick`, `vel`, `vy`, `alt`).
- El reescaneo de cadáveres ya no recorre los 15 tipos de corpse en cada pasada: solo busca los tipos que hay en muertes pendientes.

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
