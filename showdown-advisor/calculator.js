const NatDexLab = (() => {
  const calc = NationalDexCalc;
  let gen = calc.Generations.get(9);
  function setGeneration(number) { gen = calc.Generations.get(number); }
  function effectiveness(attack, defense) { return gen.types.get(key(attack))?.effectiveness[defense] ?? 1; }
  const stats = ['hp','atk','def','spa','spd','spe'];
  const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const best = (table, limit) => Object.entries(table || {}).sort((a,b) => b[1]-a[1]).slice(0,limit);
  const label = (table, value) => gen[table].get(key(value))?.name || value || '';
  const roomStates = new WeakMap();

  function candidates(profile, foe) {
    const gone = foe.prevItem || ['knocked off','consumed','eaten','popped','flung'].includes(foe.itemEffect);
    const items = foe.item ? [[key(foe.item),1]] : gone ? [['',1]] : best(profile?.items,5);
    const ability = foe.ability || foe.baseAbility;
    const abilities = ability ? [[key(ability),1]] : best(profile?.abilities,3);
    const spreads = best(profile?.spreads,8);
    const rows = [];
    for (const [item,iw] of items.length ? items : [['',1]])
      for (const [ability,aw] of abilities.length ? abilities : [['',1]])
        for (const [spread,sw] of spreads.length ? spreads : [['Serious:0/0/0/0/0/0',1]]) {
          rows.push({item,ability,spread,prior:iw*aw*sw});
        }
    return rows.sort((a,b) => b.prior-a.prior);
  }

  // Reconstruct stats from the player's exact request, including nonstandard IVs.
  const builds = new Map();
  function ownBuild(name, server, level) {
    const targets = [Number(server.condition?.split('/')[1]?.split(' ')[0]), ...stats.slice(1).map(s => server.stats?.[s])];
    const cacheKey = [gen.num,name,level,...targets].join('|');
    if (builds.has(cacheKey)) return builds.get(cacheKey);
    const base = gen.species.get(key(name))?.baseStats;
    if (gen.num < 3 || !base || targets.some(n => !Number.isFinite(n))) return {};
    for (const nature of gen.natures) {
      const evs = {}, ivs = {};
      let valid = true;
      for (let j=0;j<stats.length;j++) {
        const s = stats[j], target = targets[j];
        const mult = nature.plus === nature.minus ? 1 : nature.plus === s ? 1.1 : nature.minus === s ? .9 : 1;
        let found = false;
        for (let extra=0;extra<=94;extra++) {
          const scaled = Math.floor((2*base[s]+extra)*level/100);
          const value = s==='hp' ? (base.hp===1 ? 1 : scaled+level+10) : Math.floor((scaled+5)*mult+1e-8);
          if (value!==target) continue;
          ivs[s]=Math.min(31,extra); evs[s]=4*(extra-ivs[s]); found=true; break;
        }
        if (!found) { valid=false; break; }
      }
      if (valid) { const result={nature:nature.name,evs,ivs}; builds.set(cacheKey,result); return result; }
    }
    return {};
  }
  function snapshot(battle, own, foe, server) {
    function active(p) {
      return {name:p.speciesForme, level:p.level || 100, ratio:p.hp/p.maxhp, status:p.status,
        boosts:{...p.boosts}, types:p.getTypes().flat().filter(Boolean), item:p.item, ability:p.ability || p.baseAbility};
    }
    function side(p) {
      const c=p.side.sideConditions || {};
      return {isReflect:!!c.reflect,isLightScreen:!!c.lightscreen,isAuroraVeil:!!c.auroraveil,
        isTailwind:!!c.tailwind,isSR:!!c.stealthrock,spikes:c.spikes?.[1] || 0};
    }
    const self=active(own);
    self.build=ownBuild(self.name,server,self.level);
    self.item=server.item; self.ability=server.ability || self.ability;
    const weather={sunnyday:'Sun',raindance:'Rain',sandstorm:'Sand',snow:'Snow',hail:'Hail',desolateland:'Harsh Sunshine',primordialsea:'Heavy Rain'};
    const terrains={electricterrain:'Electric',grassyterrain:'Grassy',mistyterrain:'Misty',psychicterrain:'Psychic'};
    const terrain=(battle.pseudoWeather || []).map(c=>terrains[key(c[0])]).find(Boolean);
    return {self,enemy:active(foe),selfSide:side(own),enemySide:side(foe),ownSlot:own.side.sideid || ('p'+(own.side.n+1)),
      weather:weather[key(battle.weather)],terrain,turn:battle.turn,gameType:battle.gameType==='doubles'?'Doubles':'Singles'};
  }
  function pokemon(p, guess) {
    let build=p.build;
    if (guess) {
      const [nature,values]=guess.spread.split(':');
      build={nature,evs:Object.fromEntries(stats.map((s,i)=>[s,Number(values.split('/')[i]) || 0]))};
    }
    const opts={...build,level:p.level,boosts:p.boosts,status:p.status || '',
      item:label('items',guess ? guess.item : p.item),ability:label('abilities',guess ? guess.ability : p.ability)};
    if (p.types.length && p.types.length<=2) opts.overrides={types:p.types};
    const mon=new calc.Pokemon(gen,p.name,opts);
    mon.originalCurHP=Math.max(1,Math.round(mon.maxHP()*p.ratio));
    return mon;
  }
  function range(s, guess, name, incoming) {
    if (!gen.moves.get(key(name))) return null;
    const own=pokemon(s.self), foe=pokemon(s.enemy,guess);
    const [attacker,defender,atkSide,defSide]=incoming ? [foe,own,s.enemySide,s.selfSide] : [own,foe,s.selfSide,s.enemySide];
    const move=new calc.Move(gen,name,{ability:attacker.ability,item:attacker.item,species:attacker.name});
    if (move.category==='Status') return null;
    const field=new calc.Field({gameType:s.gameType,weather:s.weather,terrain:s.terrain,attackerSide:atkSide,defenderSide:defSide});
    const [lo,hi]=calc.calculate(gen,attacker,defender,move,field).range();
    return [100*lo/defender.maxHP(),100*hi/defender.maxHP()];
  }
  // Stop at unmodeled events. Plain consecutive attacks can share a turn:
  // carry the first target's new HP into the second attack's calculation.
  function hits(lines,snap) {
    const results=[];
    let remaining=lines;
    for(let i=0;i<2;i++) {
      const start=remaining.findIndex(l=>l.startsWith('|move|'));
      if(start<0) break;
      const next=remaining.findIndex((l,j)=>j>start && l.startsWith('|move|'));
      const part=next<0?remaining:remaining.slice(0,next);
      const hit=observed(part,snap);
      if(!hit) break;
      results.push({...hit,snap});
      if(next<0 || part.some(l=>/^\|(?:turn|switch|drag|faint)\|/.test(l))) break;
      const side=hit.incoming?'self':'enemy';
      snap={...snap,[side]:{...snap[side],ratio:snap[side].ratio-hit.loss/100}};
      remaining=remaining.slice(next);
    }
    return results;
  }
  function observed(lines, snap) {
    let move, target, incoming, health;
    for (const line of lines) {
      const [,cmd,a,b,c,...tags]=line.split('|');
      if (['','t:','inactive','inactiveoff','c','c:','upkeep','-supereffective','-resisted','-anim','-message'].includes(cmd)) continue;
      if (cmd==='move') {
        if (move) break;
        move=b; target=c; incoming=a.slice(0,2)!==snap.ownSlot;
        if (!target || a.slice(0,2)===target.slice(0,2) || tags.length) return null;
      } else if (cmd==='-damage') {
        if (!move || a!==target || c || health) return null;
        health=b;
      } else if (['turn','switch','drag','faint'].includes(cmd) && health) break;
      else return null;
    }
    if (!health || !/^\d+\/\d+/.test(health)) return null;
    const [num,den]=health.split(' ')[0].split('/').map(Number);
    const before=incoming ? snap.self.ratio : snap.enemy.ratio;
    const loss=100*(before-num/den);
    if (num<=0 || loss<=0) return null;
    return {name:move,incoming,loss,tolerance:incoming ? .1 : 200/den};
  }
  function inspect(battle, own, foe, server, profiles) {
    let state=roomStates.get(battle);
    if (!state) {state={history:new Map()};roomStates.set(battle,state);}
    const identity=(foe.searchid || foe.ident || foe.name)+'|'+foe.speciesForme;
    const log=battle.stepQueue || [];
    const prev=state.last;
    if (battle.gameType!=='doubles' && prev && prev.turn!==battle.turn && log.length>=prev.index) {
      const results=hits(log.slice(prev.index),prev.snap);
      if (results.length && prev.snap.self.build?.evs) {
        const list=state.history.get(prev.identity) || [];
        list.push(...results);state.history.set(prev.identity,list.slice(-6));
      }
    }
    const snap=snapshot(battle,own,foe,server);
    if (!prev || prev.turn!==battle.turn || prev.identity!==identity)
      state.last={turn:battle.turn,index:log.length,identity,snap};
    const profile=profiles[key(foe.speciesForme)];
    const rows=candidates(profile,foe);
    const observations=state.history.get(identity) || [];
    let used=0;
    for (const obs of observations) {
      // An item gained, revealed as consumed, or removed after a hit can change the ranges.
      if (foe.prevItem || (obs.snap.enemy.item && obs.snap.enemy.item!==foe.item)) continue;
      let any=false;
      const flags=rows.map(row=>{
        const r=range(obs.snap,row,obs.name,obs.incoming);
        const fits=r && obs.loss>=r[0]-obs.tolerance && obs.loss<=r[1]+obs.tolerance;
        if(fits) any=true; return fits;
      });
      if (!any) continue;
      used++;
      rows.forEach((row,i)=>{row.score=(row.score ?? row.prior)*(flags[i] ? 1 : .05);});
    }
    rows.sort((a,b)=>(b.score ?? b.prior)-(a.score ?? a.prior));
    return {snap,rows,profile,used,observations,identity};
  }
  return {inspect,range,label,best,observed,candidates,setGeneration,effectiveness};
})();
