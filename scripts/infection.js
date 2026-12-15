import { world, system, InputButton, ButtonState } from "@minecraft/server";
import { t } from "./i18n.js";
console.warn("[infection] entityHurt+Hit actionbar");

const map = new Map();
function getInf(p){
    if(map.has(p.id)) return map.get(p.id);
    let value=0;
    try{ value=Math.max(0,Math.min(100,Number(p.getDynamicProperty("udaw:infection"))||0)); }catch(_){ }
    map.set(p.id,value);
    return value;
}
// Protocolo UI: canal title oculto "UDAW_INF_<0-100>". Event-driven, sin loops.
// La RP lo captura en hud_screen.json y oculta el title vanilla solo si coincide.
function infProtocol(value){
    return "UDAW_INF_"+value;
}
function pushInfUI(p,v){
    // stay largo: el binding #hud_title_text_string conserva el valor sin reenvios ni loops.
    // Se reenvia en cada cambio de infeccion y al aparecer (playerSpawn).
    try{ p.onScreenDisplay.setTitle(infProtocol(v), {fadeInDuration:5, stayDuration:72000, fadeOutDuration:5, subtitle:""}); }
    catch(e){ console.warn("[infection] pushInfUI FAIL "+v+" :: "+e); }
}
function setInf(p,v){
    const c=Math.max(0,Math.min(100,v|0));
    map.set(p.id,c);
    try{ p.setDynamicProperty("udaw:infection", c); }catch(_){}
    updateDebuffs(p,c);
    pushInfUI(p,c);
    notifyTierChange(p,c);
    return c;
}

try {
    world.afterEvents.playerSpawn.subscribe(ev=>{
        system.run(()=>{
            const player=ev.player;
            setInf(player,getInf(player));
        });
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.playerSpawn: ${error}`);
}

try {
    world.afterEvents.entityDie.subscribe(ev=>{
        const player=ev.deadEntity;
        if(!player || player.typeId!=="minecraft:player") return;
        setInf(player,0);
    });
} catch (error) {
    console.warn(`[event] Could not subscribe to world.entityDie: ${error}`);
}

// Escala de infeccion en 7 tramos. Los efectos se recalculan cada vez que
// cambia el valor, asi que al curarse (comida) el jugador se queda solo con
// los efectos que le tocan por su nivel actual: la infeccion nunca es una
// sentencia, se puede salir de ella comiendo.
//   0-20   limpio
//   21-40  lentitud I
//   41-60  lentitud I + debilidad I
//   61-80  lentitud II + debilidad I + fatiga minera I
//   81-90  lentitud II + debilidad II + fatiga minera I + hambre II + nausea
//   91-99  lentitud III + debilidad II + fatiga minera II + hambre III + nausea + ceguera
//   100    todo lo anterior + wither (el Abismo te reclama; se corta comiendo)
const INFECTION_TIERS = [
    { min: 0,   effects: [] },
    { min: 21,  effects: [["slowness",0]] },
    { min: 41,  effects: [["slowness",0],["weakness",0]] },
    { min: 61,  effects: [["slowness",1],["weakness",0],["mining_fatigue",0]] },
    { min: 81,  effects: [["slowness",1],["weakness",1],["mining_fatigue",0],["hunger",1],["nausea",0]] },
    { min: 91,  effects: [["slowness",2],["weakness",1],["mining_fatigue",1],["hunger",2],["nausea",0],["blindness",0]] },
    { min: 100, effects: [["slowness",2],["weakness",1],["mining_fatigue",1],["hunger",2],["nausea",0],["blindness",0],["wither",0]] }
];
const INFECTION_EFFECTS = ["slowness","weakness","nausea","wither","mining_fatigue","hunger","blindness"];
const INFECTION_DUR = 1000000;

// 0 = sano, 6 = tramo final. Cuanto mas alto, peor.
function infectionTier(lvl){
    let tier = 0;
    for(let i=0;i<INFECTION_TIERS.length;i++){
        if(lvl>=INFECTION_TIERS[i].min) tier=i;
    }
    return tier;
}

// Aviso sonoro al cambiar de tramo: un solo sonido, sin mensajes en el chat,
// para que el jugador note que la infeccion le ha cambiado el cuerpo.
const tierMap = new Map();
function notifyTierChange(p, v){
    const tier = infectionTier(v);
    const prev = tierMap.get(p.id);
    tierMap.set(p.id, tier);
    if(prev === undefined || prev === tier) return;
    try{
        if(tier > prev){
            p.dimension.playSound("minecraft:entity.wither.ambient", p.location, {volume:0.35, pitch:1.6});
        }else{
            p.dimension.playSound("minecraft:item.honey_bottle.drink", p.location, {volume:0.45, pitch:1.0});
        }
    }catch(_){}
}

function updateDebuffs(player, lvl){
    try{
        for(const id of INFECTION_EFFECTS){
            try{ player.removeEffect(id); }catch(_){}
        }
        const tier = INFECTION_TIERS[infectionTier(lvl)];
        for(const [id, amplifier] of tier.effects){
            try{ player.addEffect(id, INFECTION_DUR, {amplifier:amplifier, showParticles:false}); }catch(_){}
        }
        // Overlay JSON UI en RP: captura el protocolo UDAW_INF_<n> del title (sin actionbar, sin loops)
    }catch(e){ console.warn("[infection] debuff fail "+e); }
}
function bar(v){
    const f=Math.round(v/10);
    return t("udaw.infection.bar", "I".repeat(f)+"-".repeat(10-f), v);
}
function addInf(player, zid){
    // 50/50: la mitad de los golpes no contagian. Si contagia, sube 1 (antes 2).
    if(Math.random()<0.5) return getInf(player);
    const nxt=setInf(player, getInf(player)+1);
    console.warn("[infection] "+player.name+" "+zid+" -> "+nxt);
    return nxt;
}

// melee fiable
try{
    world.afterEvents.entityHitEntity.subscribe(ev=>{
        const hit=ev.hitEntity, dam=ev.damagingEntity;
        if(!hit || hit.typeId!=="minecraft:player") return;
        if(!dam) return;
        const zid=dam.typeId;
        if(zid.indexOf("zombie")===-1 && zid.indexOf("plzombie")===-1) return;
        addInf(hit, zid);
    });
    console.warn("[infection] hitEntity ok");
}catch(e){ console.warn("[infection] hitEntity fail "+e); }

// daño general + proyectiles
try{
    world.afterEvents.entityHurt.subscribe(ev=>{
        const hurt=ev.hurtEntity;
        if(!hurt || hurt.typeId!=="minecraft:player") return;
        let src=ev.damageSource?.damagingEntity;
        if(!src) return;
        let zid=src.typeId;
        if(zid==="minecraft:arrow" || zid==="minecraft:snowball"){
            try{
                const comp=src.getComponent("minecraft:projectile");
                const own=comp&&comp.owner;
                if(own) zid=own.typeId;
            }catch(_){}
        }
        if(zid.indexOf("zombie")===-1) return;
        // evitar doble conteo melee ya contado por hitEntity: solo contar proyectil aquí
        if(ev.damageSource?.cause==="entityAttack") return;
        addInf(hurt, zid);
    });
    console.warn("[infection] hurt ok");
}catch(e){ console.warn("[infection] hurt fail "+e); }

function handleFood(p,id){
    let d=0;
    if(id==="minecraft:golden_apple"||id==="minecraft:enchanted_golden_apple") d=-15;
    else if(id==="minecraft:golden_carrot") d=-20;
    else if(id==="minecraft:rotten_flesh") d=5;
    else d=-3;
    const nxt=setInf(p,getInf(p)+d);
    console.warn("[infection] food "+id+" "+d+" -> "+nxt);
}
try{
    world.afterEvents.itemCompleteUse.subscribe(ev=>{
        try{
            console.warn("[infection] itemCompleteUse "+ev.itemStack?.typeId+" by "+ev.source?.name);
            const p=ev.source;
            if(!p || p.typeId!=="minecraft:player") return;
            const id=ev.itemStack?.typeId;
            if(!id) return;
            // específicos primero
            if(id==="minecraft:golden_apple"||id==="minecraft:enchanted_golden_apple"){ handleFood(p,id); return; }
            if(id==="minecraft:golden_carrot"){ handleFood(p,id); return; }
            if(id==="minecraft:rotten_flesh"){ handleFood(p,id); return; }
            // genérico: lista + componente
            const foods=new Set(["minecraft:apple","minecraft:bread","minecraft:cooked_beef","minecraft:cooked_chicken","minecraft:cooked_porkchop","minecraft:cooked_mutton","minecraft:cooked_rabbit","minecraft:baked_potato","minecraft:cookie","minecraft:melon_slice","minecraft:beetroot","minecraft:beetroot_soup","minecraft:mushroom_stew","minecraft:rabbit_stew","minecraft:pumpkin_pie","minecraft:potato","minecraft:carrot","minecraft:sweet_berries","minecraft:glow_berries","minecraft:dried_kelp","minecraft:chorus_fruit","minecraft:honey_bottle","minecraft:carrot","minecraft:potato","minecraft:beetroot"]);
            let isFood=foods.has(id);
            if(!isFood){
                try{ if(ev.itemStack.getComponent("minecraft:food")!==undefined) isFood=true; }catch(_){}
            }
            if(isFood) handleFood(p,id);
            else console.warn("[infection] not food "+id);
        }catch(e){ console.warn("[infection] food handler err "+e); }
    });
    console.warn("[infection] food ok");
}catch(e){ console.warn("[infection] food fail "+e); }

    try{
        world.afterEvents.playerBreakBlock.subscribe(ev=>{
            const p=ev.player;
            if(!p || Math.random()>=0.2) return;
            const nxt=setInf(p,getInf(p)-4);
            console.warn("[infection] break -4 -> "+nxt);
        });
        console.warn("[infection] break ok");
    }catch(e){ console.warn("[infection] break fail "+e); }

    try{
        world.afterEvents.playerButtonInput.subscribe(ev=>{
            if(ev.button!==InputButton.Sneak || ev.newButtonState!==ButtonState.Pressed) return;
            const p=ev.player;
            if(!p || Math.random()>=0.2) return;
            const nxt=setInf(p,getInf(p)-2);
            console.warn("[infection] sneak -2 -> "+nxt);
        });
        console.warn("[infection] sneak ok");
    }catch(e){ console.warn("[infection] sneak fail "+e); }

try{
    world.afterEvents.playerPlaceBlock.subscribe(ev=>{
        const p=ev.player;
        if(!p) return;
        if(Math.random()<0.5){
            const nxt=setInf(p,getInf(p)-1);
            console.warn("[infection] place -1 -> "+nxt);
        }
    });
    console.warn("[infection] place ok");
}catch(e){ console.warn("[infection] place fail "+e); }

try{
    system.afterEvents.scriptEventReceive.subscribe(ev=>{
        if(ev.id==="udaw:get_infection"){
            const p=ev.sourceEntity;
            if(p) try{
                p.sendMessage(bar(getInf(p)));
                // DEBUG biseccion: title VISIBLE (sin prefijo protocolo). Si aparece,
                // el canal BP->title funciona y el problema esta en la captura UI.
                p.onScreenDisplay.setTitle(t("udaw.infection.debug_title", getInf(p)), {fadeInDuration:10, stayDuration:40, fadeOutDuration:10});
            }catch(_){}
        }
    });
    console.warn("[infection] scriptEvent ok");
}catch(e){ console.warn("[infection] scriptEvent fail "+e); }

console.warn("[infection] ready entityHurt");
