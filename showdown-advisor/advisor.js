(() => {
  'use strict';

  const id = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const hp = pokemon => pokemon.hp / pokemon.maxhp;
  const stage = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
  const types = pokemon => pokemon.getTypes().flat().filter(Boolean);
  let profiles = {};
  let cachedKey = '', lab, scenario = 0, latest;
  window.addEventListener('natdex-advisor-data', event => {
    if (typeof event.detail === 'string') { profiles = JSON.parse(event.detail); cachedKey=''; }
  });
  const absorbs = {
    Ground: ['levitate'], Water: ['waterabsorb', 'stormdrain', 'dryskin'],
    Fire: ['flashfire', 'wellbakedbody'], Electric: ['voltabsorb', 'lightningrod', 'motordrive'],
    Grass: ['sapsipper']
  };

  function rate(move, battle, own, foe, server, dex) {
    const remaining = hp(own);
    const hazards = battle.mySide.sideConditions || {};
    const boosts = own.boosts || {};
    const ability = id(foe.ability || foe.baseAbility);
    const opponent = profiles[id(foe.speciesForme)];
    const immunity = absorbs[move.type]?.includes(ability);
    const defenderTypes = types(foe);
    const effect = defenderTypes.reduce((m, t) => {
      const code = dex.types.get(t).damageTaken?.[move.type];
      return m * ([1, 2, 0.5, 0][code] ?? 1);
    }, 1);
    // Utility scores use the same rough scale as an accurate, neutral STAB attack.
    if (move.id === 'defog' && Object.keys(hazards).some(h =>
      ['stealthrock', 'spikes', 'stickyweb', 'toxicspikes'].includes(h))) {
      if (ability === 'goodasgold') return [0, 'Blocked by Good as Gold'];
      return [165, 'Clear entry hazards for your next switch'];
    }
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

  function suggest() {
    const key = (location.pathname.slice(1) || location.hash.slice(1)).replace(/\/$/, '');
    if (!/^battle-gen9nationaldex-/.test(key)) return '';
    const room = (typeof PS !== 'undefined' && PS.rooms?.[key]) || window.app?.rooms?.[key];
    const battle = room?.battle;
    const request = room?.request;
    if (!request?.active || request.wait || battle?.ended || battle?.gameType !== 'singles') return '';
    const root = document.getElementById('room-' + key) || room.el ||
      document.querySelector('[data-roomid="' + CSS.escape(key) + '"]');
    if (!root) return '';
    const buttons = [...root.querySelectorAll('button.movebutton, button[name="chooseMove"]')]
      .filter(b => b.getClientRects().length && !b.disabled && !b.classList.contains('disabled') && b.getAttribute('aria-disabled') !== 'true');
    const own = battle.mySide.active[0], foe = battle.farSide.active[0];
    const server = request.side?.pokemon?.find(p => p.active);
    if (!own || !foe || !server || !buttons.length) return '';
    const stateKey=JSON.stringify([key,battle.turn,battle.stepQueue?.length,server,foe.speciesForme,foe.hp,own.hp,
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
    let best = null;
    for (const b of buttons) {
      const label = b.firstChild?.textContent?.trim();
      const dex = battle.dex;
      const move = dex.moves.get(label || '');
      if (!move.exists) continue;
      const [baseScore, reason] = rate(move, battle, own, foe, server, dex);
      const source = profiles[id(own.speciesForme)];
      const frequency = source?.moves[move.id] || 0;
      const roll=damage(move.name,false);
      if (roll) outgoing.push([move.name,roll]);
      const hit=typeof move.accuracy==='number' ? move.accuracy/100 : 1;
      let damageScore=roll ? (roll[0]+roll[1])*1.5*hit : baseScore;
      if (move.id==='fly') damageScore/=2;
      if (move.priority>0 && roll && roll[0]>=100*hp(foe)) damageScore*=1.4;
      const score = (baseScore===0 && move.category==='Status' ? 0 : damageScore) * (1 + .05 * frequency);
      const evidence = source ? ' · on ' + Math.round(100 * frequency) + '% of weighted ' +
        own.speciesForme + ' sets' : '';
      if (score > 0 && (!best || score > best.score)) best = {score, label, reason: reason + evidence};
    }
    const revealed=(foe.moveTrack || []).map(v=>v[0]).filter(v=>v && !v.startsWith('*'));
    const predicted=NatDexLab.best(lab.profile?.moves,4).map(([m])=>NatDexLab.label('moves',m));
    const incoming=[...new Set([...revealed,...predicted])].map(m=>[m,damage(m,true),revealed.includes(m)]).filter(r=>r[1]);
    latest={outgoing,incoming,foe,guess,roster:battle.farSide.pokemon || []};
    return best ? 'Suggested move · ' + best.label + ' — ' + best.reason : 'No clear move recommendation';
  }

  const panel = document.createElement('aside');
  panel.setAttribute('aria-live', 'polite');
  panel.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:9999;max-width:min(460px,85vw);max-height:48vh;overflow:auto;padding:8px 12px;background:#192a38;color:white;border-radius:6px;font:14px system-ui';
  const headline=document.createElement('div');
  const details=document.createElement('details'), summary=document.createElement('summary');
  summary.textContent='Battle calculator';
  const chooser=document.createElement('select');
  chooser.setAttribute('aria-label','Opponent item, ability and EV spread scenario');
  chooser.style.maxWidth='100%';
  const report=document.createElement('div');
  report.style.whiteSpace='pre-line';
  details.append(summary,chooser,report); panel.append(headline,details);
  chooser.onchange=()=>{scenario=Number(chooser.value);refresh();};
  function display() {
    const {foe,outgoing,incoming,roster}=latest;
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
      '', 'Your damage (% of opponent max HP)',...outgoing.map(([m,r])=>m+'  '+fmt(r)),
      '', 'Opponent damage (% of your max HP)',...incoming.map(([m,r,seen])=>m+'  '+fmt(r)+(seen?' · seen':' · predicted')),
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
      if (!refresh.warned) console.warn('National Dex Move Advisor:', error);
      refresh.warned = true;
    }
    if (!advice) { panel.remove(); return; }
    if (headline.textContent !== advice) headline.textContent = advice;
    if (details.open && latest) display();
    if (!panel.isConnected) document.body.append(panel);
  }
  setInterval(refresh, 400);
})();
