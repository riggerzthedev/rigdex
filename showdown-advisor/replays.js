const RigdexReplays = (() => {
  const id = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  function parse(raw, source, player = '') {
    if (raw.formatid !== 'gen9nationaldex' || raw.private || raw.password ||
        !/^(?:[a-z0-9]+-)?gen9nationaldex-\d+$/.test(raw.id)) throw Error('Choose a public Gen 9 National Dex replay JSON.');
    const sides = {p1:{team:[],moves:[]},p2:{team:[],moves:[]}};
    let winner, rated = false;
    for (const line of raw.log.split('\n')) {
      const [,cmd,a,b] = line.split('|');
      if (cmd === 'player' && sides[a] && b) sides[a].player = b;
      if (cmd === 'poke' && sides[a]) sides[a].team.push(b.split(',')[0]);
      if (cmd === 'move' && sides[a.slice(0,2)]) sides[a.slice(0,2)].moves.push(b);
      if (cmd === 'rated') rated = true;
      if (cmd === 'win') winner = id(a);
    }
    if (!winner || !Object.values(sides).some(s=>id(s.player)===winner) ||
        Object.values(sides).some(s=>s.team.length !== 6)) throw Error('Replay needs a winner and two complete previews.');
    if (source === 'Rated public' && !rated) throw Error('Replay has no rated-battle marker.');
    const records = Object.values(sides).filter(s=>source !== 'Personal' || id(s.player) === id(player))
      .map(s=>({team:s.team.sort(),moves:[...new Set(s.moves)].sort(),won:id(s.player)===winner}));
    if (!records.length) throw Error('Personal player name must match a participant.');
    return {id:raw.id,format:raw.formatid,source,records};
  }
  function tally(games,group) {
    const rows = new Map();
    for (const game of games) for (const side of game.records) {
      let names = side.team;
      if (group === 'Pairs') names = names.flatMap((p,i)=>side.team.slice(i+1).map(q=>p+' + '+q));
      if (group === 'Exact preview teams') names = [names.join(' / ')];
      if (group === 'Observed moves') names = side.moves;
      for (const name of new Set(names)) {
        const row = rows.get(name) || {name,wins:0,losses:0};
        side.won ? row.wins++ : row.losses++;
        rows.set(name,row);
      }
    }
    return [...rows.values()].sort((a,b)=>(b.wins+b.losses)-(a.wins+a.losses) || a.name.localeCompare(b.name));
  }
  return {parse,tally};
})();
