const statusLine = document.querySelector('#status');
const initial = AdvisorData.bundled();
async function render() {
  const all = await chrome.storage.local.get(null);
  const list = document.querySelector('#sources');
  list.replaceChildren();
  for (const [key, data] of [['', await initial], ...Object.entries(all).filter(([k]) => k.startsWith('source:'))]) {
    const entry = document.createElement('li');
    entry.textContent = data.name + ' · cutoff ' + data.cutoff + ' · ' + data.battles.toLocaleString() + ' battles ';
    if (key) {
      const button = document.createElement('button');
      button.textContent = 'Remove';
      button.onclick = () => chrome.storage.local.remove(key);
      entry.append(button);
    }
    list.append(entry);
  }
}
async function save(text, name) {
  const source = AdvisorData.compact(JSON.parse(text));
  const bytes = new TextEncoder().encode(JSON.stringify(source));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
  const key = 'source:' + hash;
  if (hash === (await initial).hash || (await chrome.storage.local.get(key))[key]) return name + ' is already loaded.';
  await chrome.storage.local.set({[key]: {...source, name}});
  return 'Added ' + name;
}
document.querySelector('#remote').onsubmit = async event => {
  event.preventDefault();
  try {
    const url = new URL(document.querySelector('#url').value);
    if (url.origin !== 'https://www.smogon.com' || !/^\/stats\/\d{4}-\d{2}\/chaos\/gen9nationaldex-\d+\.json$/.test(url.pathname))
      throw new Error('Use a direct National Dex chaos JSON link on www.smogon.com.');
    statusLine.textContent = 'Downloading…';
    const response = await fetch(url, {credentials: 'omit', redirect: 'error'});
    if (!response.ok) throw new Error('Download failed (HTTP ' + response.status + ').');
    statusLine.textContent = await save(await response.text(), url.pathname.split('/').slice(2).join('/'));
  } catch (error) { statusLine.textContent = error.message; }
};
document.querySelector('#files').onchange = async event => {
  const messages = [];
  for (const file of event.target.files) {
    try { messages.push(await save(await file.text(), file.name)); }
    catch (error) { messages.push(file.name + ' — ' + error.message); }
  }
  statusLine.textContent = messages.join(' ');
  event.target.value = '';
};
chrome.storage.onChanged.addListener(render);
render();
