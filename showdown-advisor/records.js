(() => {
  const field = id=>document.getElementById(id);
  const samples = fetch('ndpl-sample.json').then(r=>r.json());
  async function render() {
    const source = field('record-source').value;
    const group = field('group').value;
    const all = await chrome.storage.local.get(null);
    const games = new Map((await samples).map(g=>[g.id,g]));
    for (const [key,row] of Object.entries(all)) {
      if (key.startsWith('replay:') && row.source === source &&
          (source !== 'Personal' || row.playerKey === playerKey())) games.set(row.id,row);
    }
    const selected = [...games.values()].filter(g=>g.source === source);
    const output = field('records');
    output.replaceChildren();
    const header = document.createElement('p');
    header.textContent = 'gen9nationaldex · '+source+' · '+selected.length+' replays. Counts are team appearances. Observed moves count once per side per game.';
    output.append(header);
    for (const game of selected) {
      const link = document.createElement('a');
      link.href = 'https://replay.pokemonshowdown.com/'+game.id;
      link.textContent = game.id; output.append(link, ' ');
    }
    const pre = document.createElement('pre');
    pre.style.whiteSpace = 'pre-wrap';
    pre.textContent = RigdexReplays.tally(selected,group).map(r=>{
      const total = r.wins+r.losses;
      return r.name+' · '+r.wins+' W / '+r.losses+' L · n='+total+' · '+(100*r.wins/total).toFixed(1)+'%';
    }).join('\n');
    output.append(pre);
  }
  const playerKey = ()=>field('player').value.toLowerCase().replace(/[^a-z0-9]/g,'');
  field('replay').onchange = async event => {
    const messages = [];
    for (const file of event.target.files) {
      try {
        const game = RigdexReplays.parse(JSON.parse(await file.text()),field('record-source').value,field('player').value);
        game.playerKey = game.source === 'Personal' ? playerKey() : '';
        await chrome.storage.local.set({[['replay',game.source,game.playerKey,game.id].join(':')]:game});
        messages.push('Loaded '+game.id);
      } catch (error) { messages.push(file.name+' · '+error.message); }
    }
    event.target.value = ''; field('record-status').textContent = messages.join('\n'); await render();
  };
  for (const id of ['record-source','group','player']) field(id).onchange = render;
  render();
})();
