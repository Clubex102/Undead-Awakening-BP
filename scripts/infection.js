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

function updateDebuffs(player, lvl){
    try{
        try{ player.removeEffect("slowness"); }catch(_){}
        try{ player.removeEffect("weakness"); }catch(_){}
        try{ player.removeEffect("nausea"); }catch(_){}
        try{ player.removeEffect("wither"); }catch(_){}
        try{ player.removeEffect("mining_fatigue"); }catch(_){}
        const DUR = 1000000;
        if(lvl>=91){
            try{ player.addEffect("wither", DUR, {amplifier:0, showParticles:false}); }catch(_){}
            try{ player.addEffect("slowness", DUR, {amplifier:1, showParticles:false}); }catch(_){}
            try{ player.addEffect("weakness", DUR, {amplifier:1, showParticles:false}); }catch(_){}
            try{ player.addEffect("mining_fatigue", DUR, {amplifier:0, showParticles:false}); }catch(_){}
        }else if(lvl>=81){
            try{ player.addEffect("slowness", DUR, {amplifier:1, showParticles:false}); }catch(_){}
            try{ player.addEffect("weakness", DUR, {amplifier:1, showParticles:false}); }catch(_){}
            try{ player.addEffect("nausea", 100, {amplifier:0, showParticles:false}); }catch(_){}
        }else if(lvl>=61){
            try{ player.addEffect("slowness", DUR, {amplifier:1, showParticles:false}); }catch(_){}
            try{ player.addEffect("weakness", DUR, {amplifier:0, showParticles:false}); }catch(_){}
        }else if(lvl>=41){
            try{ player.addEffect("slowness", DUR, {amplifier:0, showParticles:false}); }catch(_){}
            try{ player.addEffect("weakness", DUR, {amplifier:0, showParticles:false}); }catch(_){}
        }else if(lvl>=21){
            try{ player.addEffect("slowness", DUR, {amplifier:0, showParticles:false}); }catch(_){}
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
