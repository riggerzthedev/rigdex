(() => {
  'use strict';

  const id = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const hp = pokemon => pokemon.hp / pokemon.maxhp;
  const stage = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
  const types = pokemon => pokemon.getTypes().flat().filter(Boolean);
  let formats = {}, profiles = {};
  let cachedKey = '', lab, scenario = 0, latest, leadCache, activeBattle, published = '';
  window.addEventListener('natdex-advisor-data', event => {
    if (typeof event.detail === 'string') {
      formats = JSON.parse(event.detail);
      cachedKey = '';
      leadCache = undefined;
    }
  });
  const absorbs = {
    Ground: ['levitate'], Water: ['waterabsorb', 'stormdrain', 'dryskin'],
    Fire: ['flashfire', 'wellbakedbody'], Electric: ['voltabsorb', 'lightningrod', 'motordrive'],
    Grass: ['sapsipper']
  };
  const openingMoves = {
    stealthrock: 'Stealth Rock', spikes: 'Spikes', toxicspikes: 'Toxic Spikes',
    stickyweb: 'Sticky Web', uturn: 'U-turn', voltswitch: 'Volt Switch',
    flipturn: 'Flip Turn', partingshot: 'Parting Shot', taunt: 'Taunt'
  };
  const pivots = new Set(['uturn','voltswitch','flipturn','partingshot','chillyreception','teleport']);
  const statusMoves = {
    thunderwave: {status:'paralysis', blocked:['Electric','Ground'], score:105},
    glare: {status:'paralysis', blocked:['Electric'], score:105},
    willowisp: {status:'burn', blocked:['Fire'], score:92},
    toxic: {status:'poison', blocked:['Poison','Steel'], score:103}
  };

  function matchup(attack, defenses) {
    return defenses.reduce((factor,type)=>factor * NatDexLab.effectiveness(attack,type),1);
  }

  function switchIns(battle, own, foe) {
    const ownTypes = types(own);
    return (battle.farSide.pokemon || []).filter(p=>p !== foe && !p.fainted && !battle.farSide.active.includes(p))
      .map(p=>({name:p.speciesForme, types:battle.dex.species.get(p.speciesForme).types || []}))
      .filter(p=>p.types.length && ownTypes.every(type=>matchup(type,p.types)<1))
      .slice(0,3);
  }

  function suggestLead(battle, request, room, key) {
    if (battle.gameType !== 'singles' || room.choice?.done || room.choice?.waiting ||
        room.choices?.alreadySwitchingIn?.length || room.choices?.serializedChoice) return '';
    // The request can arrive before Showdown has animated the public preview.
    const enemySide = request.side?.id === 'p2' ? 'p1' : 'p2';
    const loggedRoster = (battle.stepQueue || []).filter(line => line.startsWith('|poke|' + enemySide + '|'))
      .map(line => line.split('|')[3]?.split(',')[0]);
    const renderedRoster = (battle.farSide?.pokemon || []).map(p => p.speciesForme);
    const roster = loggedRoster.length >= renderedRoster.length ? loggedRoster : renderedRoster;
    if (!roster.length) return 'Rigdex · waiting for the opponent’s team preview';
    const previewKey = JSON.stringify([key, request.side?.pokemon, roster]);
    if (leadCache?.key === previewKey) return leadCache.advice;
    const opponents = roster.map(preview => {
      const species = battle.dex.species.get(preview?.replace(/-\*$/, '') || '');
      if (!species.exists) return null;
      const profile = profiles[id(preview)] || profiles[species.id];
      const moves = NatDexLab.best(profile?.moves, 6)
        .map(([name, frequency]) => ({move: battle.dex.moves.get(name), frequency}))
        .filter(({move}) => move.exists && move.category !== 'Status' && move.basePower);
      return {species, moves};
    }).filter(Boolean);
    if (!opponents.length) return 'Rigdex · could not identify the opposing team';

    function pressure(move, attacker, defender) {
      const effectiveness = matchup(move.type, defender.types);
      return move.basePower * (attacker.types.includes(move.type) ? 1.5 : 1) * effectiveness *
        (typeof move.accuracy === 'number' ? move.accuracy / 100 : 1);
    }

    let best;
    for (const pokemon of request.side?.pokemon || []) {
      if (pokemon.condition === '0 fnt' || pokemon.condition?.endsWith(' fnt')) continue;
      const species = battle.dex.species.get(pokemon.details?.split(',')[0] || '');
      if (!species.exists) continue;
      const moves = (pokemon.moves || []).map(m => battle.dex.moves.get(m)).filter(m => m.exists);
      const damaging = moves.filter(m => m.category !== 'Status' && m.basePower);
      const utility = moves.find(m => Object.hasOwn(openingMoves, m.id));
      const item = id(pokemon.item);
      const speed = (pokemon.stats?.spe || 2 * species.baseStats.spe + 36) * (item === 'choicescarf' ? 1.5 : 1);
      const matchups = opponents.map(({species: foe, moves: predicted}) => {
        const attack = Math.max(0, ...damaging.map(m => Math.min(220, pressure(m, species, foe))));
        const threat = predicted.length ? Math.max(...predicted.map(({move, frequency}) =>
          pressure(move, foe, species) * (0.65 + 0.35 * frequency))) :
          Math.max(...foe.types.map(type => pressure({type, basePower: 80}, foe, species)));
        const faster = speed > 2 * foe.baseStats.spe + 99;
        return {name: foe.name, attack, score: attack - Math.min(300, threat) * .7 + (faster ? 22 : 0)};
      });
      const worst = matchups.reduce((a, b) => a.score <= b.score ? a : b);
      const average = matchups.reduce((sum, m) => sum + m.score, 0) / matchups.length;
      const score = .7 * average + .3 * worst.score + (utility ? 22 : 0) + (item === 'focussash' ? 15 : 0);
      if (!best || score > best.score) best = {species, utility, item, matchups, worst, score};
    }
    if (!best) return 'Rigdex · could not identify your lead options';
    const covered = best.matchups.filter(m => m.attack >= 120).length;
    const reasons = [];
    if (best.utility) reasons.push(openingMoves[best.utility.id] + ' gives you an opening option');
    if (best.item === 'focussash') reasons.push('Focus Sash offers insurance at full HP');
    if (covered) reasons.push('strong move coverage into ' + covered + ' of ' + opponents.length + ' shown opponents');
    if (!reasons.length) reasons.push('best overall matchup score against the shown team');
    if (best.worst.score < 0) reasons.push('watch for ' + best.worst.name + ' as a lead');
    const advice = 'Suggested lead · ' + best.species.name + ' — ' + reasons.join(' · ');
    leadCache = {key: previewKey, advice};
    return advice;
  }

  function rate(move, battle, own, foe, server, dex) {
    const remaining = hp(own);
    const hazards = own.side.sideConditions || {};
    const boosts = own.boosts || {};
    const ability = id(foe.ability || foe.baseAbility);
    const opponent = profiles[id(foe.speciesForme)];
    const immunity = absorbs[move.type]?.includes(ability);
    const defenderTypes = types(foe);
    const effect = defenderTypes.reduce((m, t) => {
      const code = dex.types.get(id(t))?.damageTaken?.[move.type];
      return m * ([1, 2, 0.5, 0][code] ?? NatDexLab.effectiveness(move.type,t));
    }, 1);
    // Utility scores use the same rough scale as an accurate, neutral STAB attack.
    if (move.id === 'defog' && Object.keys(hazards).some(h =>
      ['stealthrock', 'spikes', 'stickyweb', 'toxicspikes'].includes(h))) {
      if (ability === 'goodasgold') return [0, 'Blocked by Good as Gold'];
      return [165, 'Clear entry hazards for your next switch'];
    }
    const enemyHazards = foe.side.sideConditions || {};
    const layerLimit = {stealthrock:1,stickyweb:1,spikes:3,toxicspikes:2}[move.id];
    const existing = enemyHazards[move.id];
    if (layerLimit && foeBench(battle) >= 2 && (!existing || Number(existing[1] || 1) < layerLimit))
      return [102, 'Set hazards to punish future switches'];
    const status = statusMoves[move.id];
    const corrosion = move.id === 'toxic' && id(server.ability || own.ability) === 'corrosion';
    if (status && !foe.status && !foe.volatiles?.substitute && ability !== 'goodasgold' &&
        (corrosion || !defenderTypes.some(t=>status.blocked.includes(t))) &&
        !immunity && !(battle.pseudoWeather || []).some(w=>id(w[0])==='mistyterrain')) {
      const physical = battle.dex.species.get(foe.speciesForme).baseStats;
      const extra = move.id==='willowisp' && physical.atk > physical.spa ? 34 : 0;
      return [(status.score + extra) * (typeof move.accuracy==='number' ? move.accuracy/100 : 1),
        'Spread '+status.status+(extra ? ' to weaken a physical attacker' : '')];
    }
    if (pivots.has(move.id) && move.category === 'Status' && !immunity && ability !== 'goodasgold' && ownBench(battle))
      return [91, 'Pivot to a teammate after seeing the opponent’s decision'];
    if (['roost', 'recover', 'softboiled', 'slackoff'].includes(move.id) && remaining < 0.55)
      return [130, 'Recover health while below 55%'];
    if (move.id === 'protect' && id(server.item) === 'toxicorb' && !own.status && !own.volatiles?.stall)
      return [125, 'Give Toxic Orb a turn to activate'];
    if (['dragondance', 'nastyplot'].includes(move.id) && remaining > .85 &&
        !(boosts[move.id === 'dragondance' ? 'atk' : 'spa'] > 0) &&
        (foe.status === 'slp' || (foe.volatiles?.mustrecharge)))
      return [150, 'Setup opportunity against a sleeping or recharging foe'];
    if (move.category === 'Status') return [0, 'Situational support move'];
    if (!effect || immunity || (move.type === 'Ground' && id(foe.item) === 'airballoon'))
      return [0, 'Known immunity'];
    let power = move.basePower;
    if (move.id === 'doubleironbash') power *= 2;
    else if (typeof move.multihit === 'number') power *= move.multihit;
    else if (Array.isArray(move.multihit)) power *= (move.multihit[0] + move.multihit[1]) / 2;
    if (move.id === 'fly') power /= 2;
    if (!power) return [0, 'Variable damage'];
    const physical = move.category === 'Physical';
    const attack = physical ? 'atk' : 'spa';
    const defense = physical || move.overrideDefensiveStat === 'def' ? 'def' : 'spd';
    const foeStats = dex.species.get(id(foe.speciesForme)).baseStats;
    const estimatedDefense = (2 * foeStats[defense] + 31) * foe.level / 100 + 5;
    const ratio = (server.stats?.[attack] || estimatedDefense) / estimatedDefense;
    const stab = types(own).includes(move.type) ? 1.5 : 1;
    let score = power * ratio * stage(boosts[attack] || 0) / stage(foe.boosts?.[defense] || 0)
      * stab * effect * (typeof move.accuracy === 'number' ? move.accuracy / 100 : 1);
    if (physical && own.status === 'brn' && id(server.ability) !== 'guts') score /= 2;
    if (move.priority > 0 && hp(foe) < 0.2) score *= 1.4;
    const likelyImmunity = ability ? 0 : (absorbs[move.type] || [])
      .reduce((sum, a) => sum + (opponent?.abilities[a] || 0), 0);
    score *= Math.max(0, 1 - likelyImmunity);
    const reason = effect > 1 ? 'Super effective' : effect < 1 ? 'Resisted' : 'Neutral damage';
    return [score, reason + (stab > 1 ? ' with same-type bonus' : '') +
      (likelyImmunity >= .05 ? ' · ability immunity risk ' + Math.round(100 * likelyImmunity) + '%' : '')];
  }

  function foeBench(battle) {
    return (battle.farSide.pokemon || []).filter(p=>!p.fainted && !battle.farSide.active.includes(p)).length;
  }

  function ownBench(battle) {
    const side = battle.nearSide || battle.mySide;
    return (side.pokemon || []).some(p=>!p.fainted && !side.active.includes(p));
  }

  function suggest() {
    latest = undefined;
    activeBattle = undefined;
    const modern = typeof PS !== 'undefined' ? PS : null;
    const classic = window.app;
    const pathKey = (location.pathname.slice(1) || location.hash.slice(1)).replace(/\/$/, '');
    const visibleKeys = [modern?.room?.id, modern?.baseRoom?.id, classic?.curRoom?.id, classic?.curSideRoom?.id,
      pathKey, modern?.leftPanel?.id, modern?.rightPanel?.id];
    let key, format, room, root;
    for (const candidate of new Set(visibleKeys)) {
      const match = /^battle-(gen([1-9])[a-z0-9]+)-/.exec(candidate || '');
      if (!match) continue;
      const battleRoom = modern?.rooms?.[candidate] || classic?.rooms?.[candidate];
      if (!battleRoom?.request?.side || battleRoom.battle?.ended) continue;
      const element = document.getElementById('room-' + candidate) || battleRoom.el;
      if (!element?.getClientRects().length) continue;
      [key, format, room, root] = [candidate, match, battleRoom, element];
      break;
    }
    if (!room) return '';
    activeBattle = key;
    profiles = formats[format[1]] || {};
    NatDexLab.setGeneration(Number(format[2]));
    const battle = room?.battle;
    const request = room?.request;
    if (!request || request.wait || battle?.ended || !['singles','doubles'].includes(battle?.gameType)) return '';
    if (request.teamPreview || request.requestType === 'team') return suggestLead(battle, request, room, key);
    if (!request.active) return '';
    const buttons = [...root.querySelectorAll('button.movebutton, button[name="chooseMove"]')]
      .filter(b => b.getClientRects().length && !b.disabled && !b.classList.contains('disabled') && b.getAttribute('aria-disabled') !== 'true');
    const doubles = battle.gameType === 'doubles';
    const slot = doubles ? (room.choices?.index() ?? room.choice?.choices?.length ?? 0) : 0;
    const own = (battle.nearSide || battle.mySide).active[slot];
    const opponents = battle.farSide.active.filter(p => p && !p.fainted);
    const targetKey = JSON.stringify([key,opponents.map(p=>p.ident || p.name)]);
    if (target.dataset.key !== targetKey) {
      target.replaceChildren(...opponents.map((p,i)=>new Option(p.speciesForme,String(i))));
      target.dataset.key=targetKey;
    }
    target.hidden = !doubles;
    const foe = opponents[Number(target.value) || 0];
    const server = request.side?.pokemon?.filter(p => p.active)[slot];
    if (!own || !foe || !server || !buttons.length) return '';
    const stateKey=JSON.stringify([key,slot,target.value,battle.turn,battle.stepQueue?.length,server,foe.speciesForme,foe.hp,own.hp,
      foe.item,foe.ability,foe.boosts,own.boosts,battle.weather,battle.pseudoWeather,buttons.map(b=>b.textContent)]);
    if (cachedKey!==stateKey) {
      lab=NatDexLab.inspect(battle,own,foe,server,profiles);
      cachedKey=stateKey;
      scenario=0;
      lab.ranges=new Map();
    }
    const guess=lab.rows[scenario] || lab.rows[0];
    function damage(name,incoming) {
      const k=[scenario,name,incoming].join('|');
      if (!lab.ranges.has(k)) lab.ranges.set(k,NatDexLab.range(lab.snap,guess,name,incoming));
      return lab.ranges.get(k);
    }
    const outgoing=[];
    const possibleSwitches = doubles ? [] : switchIns(battle, own, foe);
    const canPivot = request.side.pokemon.some(p=>!p.active && !p.condition?.endsWith(' fnt'));
    let best = null;
    for (const b of buttons) {
      const command = /^\/move (\d+)/.exec(b.dataset.cmd || '');
      const offered = request.active[slot]?.moves?.[Number(command?.[1] || b.value) - 1];
      if (offered?.disabled && !b.dataset.cmd?.includes(' zmove')) continue;
      const label = b.dataset.move || offered?.name || offered?.move || b.firstChild?.textContent?.trim();
      const dex = battle.dex;
      const move = dex.moves.get(label || '');
      if (!move.exists) continue;
      if (doubles && move.category !== 'Status' && ['adjacentAlly','adjacentAllyOrSelf','self'].includes(b.dataset.target || offered?.target)) continue;
      const [baseScore, reason] = rate(move, battle, own, foe, server, dex);
      const source = profiles[id(own.speciesForme)];
      const frequency = source?.moves[move.id] || 0;
      const roll=damage(move.name,false);
      if (roll) outgoing.push([move.name,roll]);
      const hit=typeof move.accuracy==='number' ? move.accuracy/100 : 1;
      const remaining = 100*hp(foe);
      const guaranteedKO = roll && roll[0]>=remaining;
      let damageScore = roll ? (Math.min(roll[0],remaining)+Math.min(roll[1],remaining))*1.5*hit : baseScore;
      if (guaranteedKO) damageScore += 65*hit;
      if (move.id==='fly') damageScore/=2;
      if (move.priority>0 && guaranteedKO) damageScore*=1.4;
      let explanation = reason;
      if (roll) explanation += ' · '+roll.map(n=>n.toFixed(0)).join('–')+'% if '+foe.speciesForme+' stays in';
      if (move.category !== 'Status' && possibleSwitches.length && move.basePower) {
        const switchEffectiveness = possibleSwitches.map(p=>matchup(move.type,p.types));
        const switchPressure = Math.min(180, move.basePower * (types(own).includes(move.type) ? 1.5 : 1) *
          hit * switchEffectiveness.reduce((sum,value)=>sum+value,0)/switchEffectiveness.length);
        damageScore = .78*damageScore + .22*switchPressure;
        if (switchEffectiveness.every(value=>value>=1)) explanation += ' · also covers '+possibleSwitches.map(p=>p.name).join(' / ');
        else if (switchEffectiveness.some(value=>value===0))
          explanation += ' · switch immunity risk from '+possibleSwitches.filter((_,i)=>switchEffectiveness[i]===0).map(p=>p.name).join(' / ');
      }
      if (move.category !== 'Status' && pivots.has(move.id) && canPivot && damageScore > 0) {
        damageScore += possibleSwitches.length ? 42 : 24;
        explanation += ' · pivot to a teammate if it connects';
      }
      const score = damageScore * (1 + .05 * frequency);
      const evidence = source ? ' · on ' + Math.round(100 * frequency) + '% of weighted ' +
        own.speciesForme + ' sets' : '';
      if (score > 0 && (!best || score > best.score)) best = {score, label, reason: explanation + evidence};
    }
    const revealed=(foe.moveTrack || []).map(v=>v[0]).filter(v=>v && !v.startsWith('*'));
    const seenIds=new Set(revealed.map(id));
    const predicted=NatDexLab.best(lab.profile?.moves,Infinity).filter(([m])=>!seenIds.has(m))
      .slice(0,Math.max(0,4-seenIds.size)).map(([m])=>NatDexLab.label('moves',m));
    const incoming=[...new Set([...revealed,...predicted])].map(m=>[m,damage(m,true),revealed.includes(m)]).filter(r=>r[1]);
    latest={outgoing,incoming,foe,guess,possibleSwitches,roster:battle.farSide.pokemon || []};
    const doublesLabel = doubles ? own.speciesForme+' vs '+foe.speciesForme+' · ' : '';
    return best ? doublesLabel+'Suggested move · ' + best.label + ' — ' + best.reason : 'No clear move recommendation';
  }

  const panel = document.createElement('aside');
  panel.setAttribute('aria-live', 'polite');
  panel.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:9999;max-width:min(460px,85vw);max-height:48vh;overflow:auto;padding:8px 12px;background:#192a38;color:white;border-radius:6px;font:14px system-ui';
  const headline=document.createElement('div');
  const details=document.createElement('details'), summary=document.createElement('summary');
  summary.textContent='Battle calculator';
  const chooser=document.createElement('select');
  const target=document.createElement('select');
  target.setAttribute('aria-label','Opposing Pokémon for doubles calculation');
  target.onchange=()=>refresh();
  chooser.setAttribute('aria-label','Opponent item, ability and EV spread scenario');
  chooser.style.maxWidth='100%';
  const report=document.createElement('div');
  report.style.whiteSpace='pre-line';
  details.append(summary,target,chooser,report); panel.append(headline,details);
  chooser.onchange=()=>{scenario=Number(chooser.value);refresh();};
  window.addEventListener('rigdex-calculator-scenario', event => {
    const selected = event.detail;
    if (!latest || !Number.isInteger(selected) || selected < 0 || selected >= Math.min(20,lab.rows.length)) return;
    scenario = selected;
    refresh();
  });
  function display() {
    const {foe,outgoing,incoming,possibleSwitches,roster}=latest;
    const options=lab.rows.slice(0,20).map(row=>
      [NatDexLab.label('items',row.item)||'No item',NatDexLab.label('abilities',row.ability)||'Unknown ability',row.spread].join(' · '));
    const optionKey=JSON.stringify(options);
    if (chooser.dataset.options!==optionKey) {
      chooser.replaceChildren(...options.map((line,i)=>new Option(line,String(i))));
      chooser.dataset.options=optionKey;
    }
    chooser.value=String(scenario);
    const fmt=r=>r.map(v=>v.toFixed(1)).join('–')+'%';
    const text=[
      'Opponent scenario · '+foe.speciesForme,
      'Revealed item: '+(foe.item || (foe.prevItem ? 'previously '+foe.prevItem : 'unknown')),
      'Revealed ability: '+(foe.ability || foe.baseAbility || 'unknown'),
      'EV order: HP / Atk / Def / SpA / SpD / Spe',
      'Damage observations used: '+lab.used+' of '+lab.observations.length,
      ...lab.observations.slice(-3).map(o=>'Turn '+o.snap.turn+' · '+o.name+' · '+o.loss.toFixed(1)+'% '+(o.incoming?'taken':'dealt')),
      ...(possibleSwitches.length ? ['Possible switch-ins · '+possibleSwitches.map(p=>p.name).join(' / ')] : []),
      '', 'Estimated damage for your options (% of opponent max HP)',...outgoing.map(([m,r])=>m+'  '+fmt(r)),
      '', 'Estimated opponent damage (% of your max HP)',...incoming.map(([m,r,seen])=>m+'  '+fmt(r)+(seen?' · seen':' · predicted')),
      '', 'Opponent team · likely items',
      ...roster.map(p=>{
        const choices=NatDexLab.best(profiles[id(p.speciesForme)]?.items,2);
        return p.speciesForme+' · '+(p.item || (p.prevItem?'lost '+p.prevItem:choices.map(([k,v])=>NatDexLab.label('items',k)+' '+Math.round(v*100)+'%').join(', ')) || 'unknown');
      })
    ].join('\n');
    if(report.textContent!==text) report.textContent=text;
  }
  function refresh() {
    let advice = '';
    try { advice = suggest(); }
    catch (error) {
      if (!refresh.warned) console.warn('Rigdex Move Advisor:', error);
      refresh.warned = true;
      advice = activeBattle ? 'Rigdex · could not read the current battle decision' : '';
    }
    if (latest) display();
    const snapshot = activeBattle ? JSON.stringify({
      battle:activeBattle,
      advice:advice || 'Waiting for your next decision in Showdown',
      report:latest ? report.textContent : '',
      scenarios:latest ? JSON.parse(chooser.dataset.options) : [],
      scenario
    }) : '';
    if (snapshot !== published) {
      window.dispatchEvent(new CustomEvent('rigdex-calculator-update',{detail:snapshot || null}));
      published = snapshot;
    }
    if (!advice) { panel.remove(); return; }
    if (headline.textContent !== advice) headline.textContent = advice;
    details.hidden = !latest;
    if (!panel.isConnected) document.body.append(panel);
  }
  window.addEventListener('rigdex-calculator-ready', () => { published = ''; refresh(); });
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(records => {
      if (records.some(record=>record.target.closest?.('[id^="room-battle-"]'))) refresh();
    }).observe(document,{childList:true,subtree:true});
  }
  setInterval(refresh, 400);
})();
