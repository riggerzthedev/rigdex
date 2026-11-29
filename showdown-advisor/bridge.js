(async () => {
  const initial = await AdvisorData.bundled();
  let revision = 0;
  async function publish() {
    const version = ++revision;
    const all = await chrome.storage.local.get(null);
    if (version !== revision) return;
    const sources = [initial, ...Object.entries(all).filter(([k]) => k.startsWith('source:')).map(([, v]) => v)];
    const formats = Object.create(null);
    for (const source of sources) (formats[source.format || 'gen9nationaldex'] ||= []).push(source);
    for (const key of Object.keys(formats)) formats[key] = AdvisorData.combine(formats[key]);
    window.dispatchEvent(new CustomEvent('natdex-advisor-data', {detail: JSON.stringify(formats)}));
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.keys(changes).some(k => k.startsWith('source:'))) publish();
  });
  await publish();
})();
