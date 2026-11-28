(async () => {
  const initial = await AdvisorData.bundled();
  let revision = 0;
  async function publish() {
    const version = ++revision;
    const all = await chrome.storage.local.get(null);
    if (version !== revision) return;
    const sources = [initial, ...Object.entries(all).filter(([k]) => k.startsWith('source:')).map(([, v]) => v)];
    window.dispatchEvent(new CustomEvent('natdex-advisor-data', {detail: JSON.stringify(AdvisorData.combine(sources))}));
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.keys(changes).some(k => k.startsWith('source:'))) publish();
  });
  await publish();
})();
