const RigdexTeams = (() => {
  const rankings = new Set('gholdengo zamazenta dianciemega ogerponwellspring dragonite garchomp gliscor kingambit kyurem landorustherian slowkinggalar tapulele tinglu tornadustherian toxapex'.split(' '));
  const rankingUrl = 'https://www.smogon.com/forums/threads/sv-national-dex-viability-rankings.3791793/';
  const sorted = table => Object.entries(table || {}).sort((a,b) => b[1]-a[1]).map(([id]) => id);
  const roles = {
    hazards: ['stealthrock','spikes','stickyweb'],
    removal: ['rapidspin','defog','mortalspin','tidyup','courtchange'],
    pivot: ['uturn','voltswitch','flipturn','teleport','partingshot','chillyreception'],
    recovery: ['wish','recover','roost','slackoff','softboiled','shoreup']
  };
  function generate(source, preferred = []) {
    const format = source.format || 'gen9nationaldex';
    const gen = NationalDexCalc.Generations.get(Number(format[3]));
    const team = [], families = new Set(), filled = new Set(), types = new Set();
    const pressure = new Map();
    const candidates = [];
    for (const [id,row] of Object.entries(source.profiles)) {
      if (!(row.usage >= .01)) continue;
      const species = gen.species.get(id);
      if (!species) continue;
      const item = sorted(row.items)[0], ability = sorted(row.abilities)[0];
      const choice = /^choice/.test(item);
      const moves = sorted(row.moves).map(m => gen.moves.get(m)).filter(m => m &&
        (!choice || (m.category !== 'Status' && !['fly','bounce','dig','dive','solarbeam','solarblade'].includes(m.id)) ||
          ['trick','switcheroo'].includes(m.id))).slice(0,4);
      if (moves.length !== 4) continue;
      const jobs = Object.keys(roles).filter(role => moves.some(m => roles[role].includes(m.id)));
      if (item === 'choicescarf' || species.baseStats.spe >= 110 || moves.some(m => m.priority > 0 && m.category !== 'Status')) jobs.push('speed control');
      const matchups = new Map();
      for (const type of gen.types) {
        let multiplier = species.types.reduce((n,t)=>n*(type.effectiveness[t] ?? 1),1);
        if ((type.name === 'Ground' && ability === 'levitate') || (type.name === 'Water' && ability === 'waterabsorb')) multiplier=0;
        matchups.set(type.name,multiplier);
      }
      candidates.push({id,row,species,item,ability,moves,jobs,matchups,family:species.baseSpecies || species.name.split('-Mega')[0]});
    }
    while (team.length < 6) {
      let winner, best = -Infinity, why;
      for (const c of candidates) {
        if (families.has(c.family) || (c.species.name.includes('-Mega') && team.some(p=>p.species.name.includes('-Mega')))) continue;
        const newJobs = c.jobs.filter(j => !filled.has(j));
        const partner = team.reduce((sum,p) => sum + (p.row.teammates?.[c.id] || 0) + (c.row.teammates?.[p.id] || 0),0);
        const ranked = format === 'gen9nationaldex' && rankings.has(c.id);
        const guided = preferred.includes(c.id);
        const covers = [...pressure].filter(([t,n])=>n>0 && c.matchups.get(t)<1).map(([t])=>t);
        const compounds = [...pressure].filter(([t,n])=>n>0 && c.matchups.get(t)>1).length;
        const score = Math.sqrt(c.row.usage) + partner / Math.max(1,team.length) + newJobs.length * .25 +
          c.species.types.filter(t=>!types.has(t)).length * .14 + .18 * ranked + .4 * guided + .16*covers.length - .16*compounds;
        if (score > best) {
          best = score; winner = c;
          why = [(100*c.row.usage).toFixed(1)+'% usage', ...newJobs, ...(partner ? ['frequent teammate'] : []),
            ...(covers.length ? ['covers '+covers.join('/')+' weaknesses'] : []),
            ...(ranked ? ['S through A+ in the SV National Dex rankings'] : []), ...(guided ? ['your source preference'] : [])].join(' · ');
        }
      }
      if (!winner) throw Error('Fewer than six distinct eligible species have usable sets at 1% usage. Import a complete chaos archive.');
      team.push({...winner,why}); families.add(winner.family);
      for (const [t,multiplier] of winner.matchups) pressure.set(t,(pressure.get(t)||0)+Math.sign(multiplier-1));
      winner.jobs.forEach(j=>filled.add(j)); winner.species.types.forEach(t=>types.add(t));
    }
    const sets = team.map(({species,row,item,ability,moves}) => {
      const [nature,spread] = (sorted(row.spreads)[0] || '').split(':');
      const evs = spread?.split('/').map((n,i)=>Number(n) ? n+' '+['HP','Atk','Def','SpA','SpD','Spe'][i] : '').filter(Boolean);
      return [species.name + (gen.items.get(item)?.name ? ' @ '+gen.items.get(item).name : ''),
        gen.num >= 3 && ability && 'Ability: '+(gen.abilities.get(ability)?.name || ability),
        gen.num >= 3 && evs?.length && 'EVs: '+evs.join(' / '), gen.num >= 3 && nature && nature+' Nature',
        ...moves.map(m=>'- '+m.name)].filter(Boolean).join('\n');
    });
    return {sets:sets.join('\n\n'), reasons:team.map(c=>c.species.name+' · '+c.why).join('\n'), rankingUrl};
  }
  return {generate,rankingUrl};
})();
