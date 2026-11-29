const source = new URLSearchParams(location.search).get('source');
const key = 'calculator:' + source;
const note = document.querySelector('#advice');
const report = document.querySelector('#report');
const select = document.querySelector('#scenario');
select.onchange = () => chrome.runtime.sendMessage({
  type:'rigdex-calculator-scenario',scenario:Number(select.value)
});
function render(state) {
  if (!state) return;
  const {view,paused} = state;
  note.textContent = paused ? 'Open your battle room in Showdown to resume live advice.' : view.advice;
  report.textContent = view.report;
  document.querySelector('#scenario-label').hidden = paused || !view.scenarios.length;
  select.replaceChildren(...view.scenarios.map((name,i)=>new Option(name,String(i))));
  select.value = String(view.scenario);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[key]) render(changes[key].newValue);
});
chrome.storage.session.get(key).then(result=>render(result[key]));
