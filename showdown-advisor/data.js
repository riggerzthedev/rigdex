const AdvisorData = (() => {
  const key = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  function compact(raw) {
    if (!/^gen[1-9][a-z0-9]+$/.test(raw?.info?.metagame) || !raw.data || !Object.keys(raw.data).length)
      throw new Error('Choose a Smogon chaos JSON file.');
    const profiles = Object.create(null);
    for (const [name, stats] of Object.entries(raw.data)) {
      const abilities = Object.entries(stats.Abilities || {});
      const total = abilities.reduce((s, [, v]) => s + v, 0);
      if (!Number.isFinite(total) || !stats.Moves || !abilities.length)
        throw new Error('Invalid move or ability data for ' + name);
      if (total <= 0) continue;
      function frequencies(entries, labels = key) {
        const result = Object.create(null);
        for (const [label, weight] of entries) {
          if (!Number.isFinite(weight) || weight < 0) throw new Error('Invalid weight for ' + name);
          const fraction = Math.min(1, weight / total);
          if (fraction >= .005) result[labels(label)] = Math.round(fraction * 1000) / 1000;
        }
        return result;
      }
      profiles[key(name)] = {usage: Number.isFinite(stats.usage) ? stats.usage : null,
        teammates: frequencies(Object.entries(stats.Teammates || {}).filter(([, weight]) => weight > 0)),
        moves: frequencies(Object.entries(stats.Moves)), abilities: frequencies(abilities),
        items: frequencies(Object.entries(stats.Items || {})), spreads: frequencies(Object.entries(stats.Spreads || {}), label => label)};
    }
    if (!Object.keys(profiles).length) throw new Error('File contains no weighted observations.');
    return {profiles, format: raw.info.metagame, battles: raw.info['number of battles'], cutoff: raw.info.cutoff};
  }
  async function bundled() {
    const response = await fetch(chrome.runtime.getURL('october-2026.json'));
    if (!response.ok) throw new Error('Could not load bundled October data.');
    return response.json();
  }
  function combine(sources) {
    const profiles = Object.create(null);
    for (const source of sources) {
      for (const [name, row] of Object.entries(source.profiles)) {
        const out = profiles[name] ||= {count: 0, moves: Object.create(null), abilities: Object.create(null),
          items: Object.create(null), spreads: Object.create(null)};
        out.count++;
        for (const field of ['moves', 'abilities', 'items', 'spreads'])
          for (const [id, fraction] of Object.entries(row[field] || {}))
            out[field][id] = (out[field][id] || 0) + fraction;
      }
    }
    for (const row of Object.values(profiles))
      for (const field of ['moves', 'abilities', 'items', 'spreads'])
        for (const id of Object.keys(row[field])) row[field][id] /= row.count;
    return profiles;
  }
  return {compact, bundled, combine};
})();
