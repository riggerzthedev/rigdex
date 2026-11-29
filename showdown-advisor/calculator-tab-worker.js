const pending = new Map();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.type === 'rigdex-calculator-scenario' &&
      sender.url?.startsWith(chrome.runtime.getURL('calculator-tab.html') + '?')) {
    const source = Number(new URL(sender.url).searchParams.get('source'));
    chrome.tabs.sendMessage(source, message).catch(console.warn);
    return;
  }
  if (message.type !== 'rigdex-calculator-update' || sender.frameId !== 0 ||
      !sender.url?.startsWith('https://play.pokemonshowdown.com/') || !sender.tab) return;
  const source = sender.tab.id;
  const operation = (pending.get(source) || Promise.resolve()).catch(console.warn)
    .then(() => update(source, message.snapshot));
  pending.set(source, operation);
  operation.then(() => respond({ok:true}), error => {
    console.warn('Rigdex calculator tab:', error);
    respond({ok:false});
  }).finally(() => {
    if (pending.get(source) === operation) pending.delete(source);
  });
  return true;
});

async function update(source, snapshot) {
  const key = 'calculator:' + source;
  const previous = (await chrome.storage.session.get(key))[key];
  if (!snapshot) {
    if (previous) await chrome.storage.session.set({[key]:{...previous,paused:true}});
    return;
  }
  const view = JSON.parse(snapshot);
  if (!/^battle-gen[1-9][a-z0-9]+-/.test(view.battle)) return;
  let calculator = previous?.calculator;
  if (previous?.view.battle !== view.battle) {
    const existing = calculator && await chrome.tabs.get(calculator).catch(() => null);
    if (!existing) {
      const tab = await chrome.tabs.create({
        url:chrome.runtime.getURL('calculator-tab.html') + '?source=' + source,
        openerTabId:source, active:false
      });
      calculator = tab.id;
    }
  }
  if (previous?.view.battle === view.battle && !view.report && !view.advice.startsWith('Suggested lead')) {
    view.report = previous.view.report;
  }
  await chrome.storage.session.set({[key]:{calculator,view,paused:false}});
}
