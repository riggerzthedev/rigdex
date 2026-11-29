// Run from any directory with node --test tests/advisor.cjs.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const folder = path.join(__dirname,'../showdown-advisor');
const read = name => fs.readFileSync(path.join(folder,name),'utf8');
const context = vm.createContext({});
for (const file of ['vendor/calc.js','calculator.js','data.js','teams.js','replays.js'])
  vm.runInContext(read(file),context);
const {lab,teams,replays,data} = vm.runInContext('({lab:NatDexLab,teams:RigdexTeams,replays:RigdexReplays,data:AdvisorData})',context);
const archive = JSON.parse(read('october-2026.json'));
test('published three-game preview sample has six sides and one winner per game',()=>{
  const games = JSON.parse(read('ndpl-sample.json'));
  assert.equal(new Set(games.map(g=>g.id)).size,3);
  for (const g of games) {
    assert.equal(g.records.filter(s=>s.won).length,1);
    assert.equal(g.records.length,2);
    assert.ok(g.records.every(s=>s.team.length===6 && s.moves.length));
  }
  for (const [group,total] of [['Exact preview teams',6],['Pairs',90],['Pokémon',36]]) {
    const rows = replays.tally(games,group);
    assert.equal(rows.reduce((n,r)=>n+r.wins,0),total/2);
    assert.equal(rows.reduce((n,r)=>n+r.losses,0),total/2);
  }
});
test('generation and low usage survive import; team draft applies its own cutoff',()=>{
  const input = {info:{metagame:'gen8uu'},data:{Pikachu:{usage:.001,Abilities:{static:1},Moves:{thunderbolt:1}}}};
  const source = data.compact(input);
  assert.equal(source.format,'gen8uu');
  assert.equal(source.profiles.pikachu.moves.thunderbolt,1);
  const draft = teams.generate(archive);
  assert.equal(draft.sets.split('\n\n').length,6);
  assert.equal(draft.sets.match(/^- /gm).length,24);
  assert.ok(draft.reasons.includes('rankings'));
  assert.ok(!teams.generate({...archive,format:'gen9ou'}).reasons.includes('rankings'));
});
test('overlapping damage ranges retain two sets; item reveal supersedes both priors',()=>{
  const side = n=>({n,sideConditions:{}});
  const mon = (name,slot)=>({name,speciesForme:name,side:side(slot),level:100,hp:100,maxhp:100,getTypes:()=>[['Normal'],'']});
  const own=mon('Snorlax',0), foe=mon('Snorlax',1);
  const server={condition:'461/461',stats:{atk:256,def:166,spa:166,spd:256,spe:96}};
  const profile={snorlax:{items:{leftovers:.6,heavydutyboots:.4},spreads:{'Serious:0/0/0/0/0/0':1}}};
  const battle={turn:1,stepQueue:[]};
  const first=lab.inspect(battle,own,foe,server,profile);
  const ranges=first.rows.map(row=>lab.range(first.snap,row,'Body Slam',false));
  const loss=Math.round((ranges[0][0]+ranges[0][1])/2);
  assert.ok(ranges.every(([min,max])=>loss>=min && loss<=max));
  foe.hp-=loss;
  battle.stepQueue.push('|inactive|Time remaining','|move|p1a: Snorlax|Body Slam|p2a: Snorlax','|-damage|p2a: Snorlax|'+foe.hp+'/100','|turn|2');
  battle.turn++;
  const next=lab.inspect(battle,own,foe,server,profile);
  assert.equal(next.used,1);
  assert.ok(next.rows.every(r=>r.score===r.prior));
  foe.item='Life Orb';
  assert.ok(lab.inspect(battle,own,foe,server,profile).rows.every(r=>r.item==='lifeorb'));
});
test('a side-panel battle recommends a lead from preview protocol before active moves',()=>{
  const elements = [];
  const roomId = 'battle-gen9championsnationaldex-123';
  const gen = vm.runInContext('NationalDexCalc.Generations.get(9)',context);
  const dex = Object.fromEntries(['species','moves','types'].map(table=>[table,{get(name) {
    const value = gen[table].get(name.toLowerCase().replace(/[^a-z0-9]/g,''));
    return {...value,exists:!!value};
  }}]));
  const room = {
    battle:{gameType:'singles',dex,farSide:{pokemon:[]},stepQueue:[]},
    request:{teamPreview:true,side:{id:'p2',pokemon:[
      {details:'Melmetal',moves:['thunderpunch']},
      {details:'Keldeo, L100',moves:['icywind','surf'],item:'Choice Scarf'}
    ]}},
    choice:{done:0}
  };
  const buttons = [];
  let refresh;
  let snapshot;
  Object.assign(context,{
    console,
    location:{pathname:'/',hash:''},
    window:{app:{curSideRoom:{id:roomId},rooms:{[roomId]:room}},addEventListener() {},
      dispatchEvent(event) { if (event.type==='rigdex-calculator-update') snapshot=JSON.parse(event.detail); }},
    CustomEvent:class {constructor(type, options) {this.type=type;this.detail=options.detail;}},
    setInterval(callback) { refresh=callback; },
    document:{
      createElement(tag) {
        const element = {tag,style:{},dataset:{},append() {},replaceChildren() {},setAttribute() {},
          remove() { this.isConnected=false; }};
        elements.push(element);
        return element;
      },
      getElementById:id=>id==='room-'+roomId ? {getClientRects:()=>[{}],querySelectorAll:()=>buttons} : null,
      body:{append(panel) { panel.isConnected=true; }}
    },
    Option:class {}
  });
  vm.runInContext(read('advisor.js'),context);
  refresh();
  assert.match(elements[1].textContent,/waiting for the opponent/);
  room.battle.stepQueue.push('|poke|p1|Garchomp, M|','|poke|p2|Melmetal|');
  refresh();
  assert.match(elements[1].textContent,/Suggested lead · Keldeo/);
  assert.equal(snapshot.advice,elements[1].textContent);
  assert.ok(elements[0].isConnected);
  assert.ok(elements[2].hidden);
  room.choice.done=1;
  refresh();
  assert.equal(elements[0].isConnected,false);

  const player = {active:true,condition:'461/461',stats:{atk:256,def:166,spa:166,spd:256,spe:96}};
  const nearSide = {sideid:'p2',active:[]}, farSide = {sideid:'p1',active:[]};
  const active = (speciesForme,side)=>({speciesForme,name:speciesForme,level:100,hp:100,maxhp:100,
    side,getTypes:()=>[dex.species.get(speciesForme).types]});
  nearSide.active.push(active('Snorlax',nearSide));
  farSide.active.push(active('Garchomp',farSide));
  farSide.pokemon = [...farSide.active,active('Gholdengo',farSide)];
  Object.assign(room.battle,{nearSide,farSide,turn:1});
  room.request = {side:{pokemon:[player]},active:[{moves:[{name:'Tackle'},{name:'Will-O-Wisp'}]}]};
  for (const cmd of ['/move 1','/move 2']) buttons.push({dataset:{cmd},getClientRects:()=>[{}],
    getAttribute:()=>null,classList:{contains:()=>false}});
  refresh();
  assert.match(snapshot.advice,/Will-O-Wisp.*physical attacker/);
  assert.match(snapshot.report,/Possible switch-ins · Gholdengo/);
  assert.match(snapshot.report,/Tackle/);
});

test('calculator tab opens once and is reused across battles',async()=>{
  let onMessage, createCount = 0;
  const values = {};
  const chrome = {
    runtime:{onMessage:{addListener(listener) { onMessage=listener; }},getURL:path=>'chrome-extension://rigdex/'+path},
    tabs:{
      async create(options) {
        assert.equal(options.openerTabId,17);
        assert.equal(options.active,false);
        createCount++;
        return {id:42};
      },
      async get(id) { assert.equal(id,42); return {id}; }
    },
    storage:{session:{
      async get(key) { return {[key]:values[key]}; },
      async set(entries) { Object.assign(values,entries); }
    }}
  };
  vm.runInNewContext(read('calculator-tab-worker.js'),{chrome,console});
  function update(view) {
    return new Promise(resolve=>onMessage({type:'rigdex-calculator-update',snapshot:view && JSON.stringify(view)},
      {frameId:0,tab:{id:17},url:'https://play.pokemonshowdown.com/'},resolve));
  }
  const first = {battle:'battle-gen9nationaldex-123',advice:'Suggested lead',report:''};
  await update(first);
  await update({...first,advice:'Suggested move',report:'Damage range'});
  await update({...first,advice:'Waiting'});
  assert.equal(values['calculator:17'].view.report,'Damage range');
  await update(null);
  assert.ok(values['calculator:17'].paused);
  await update({...first,battle:'battle-gen9nationaldex-124'});
  assert.equal(createCount,1);
  assert.equal(values['calculator:17'].view.report,'');
});
