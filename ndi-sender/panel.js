// The control window's page (panel.html). It only shows what main.js sends and passes clicks back.
const $ = (s) => document.querySelector(s);
const radio = (v) => $(`input[name=mode][value=${v}]`);
let T = {};
const fill = (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i]);

function show(id, cls, title, detail) {
  const el = $(id);
  el.className = 'status ' + cls;
  el.querySelector('b').textContent = title;
  el.querySelector('p').textContent = detail;
}

function render(s) {
  if (s.pp.connected) show('#pp', 'ok', T.ppOk, [s.pp.version, fill(T.ppOkDetail, s.pp.port)].filter(Boolean).join(' · '));
  else show('#pp', 'bad', T.ppNo, s.connection.mode === 'auto' ? T.ppNoAuto : fill(T.ppNoManual, s.pp.host, s.pp.port));

  const rate = `${s.ndi.source} · ${s.ndi.width}×${s.ndi.height}`;
  if (s.ndi.error) show('#ndi', 'bad', T.ndiError, fill(T.ndiErrorDetail, s.ndi.name));
  else if (!s.ndi.up) show('#ndi', '', T.ndiStarting, rate);
  else if (s.ndi.receivers) show('#ndi', 'ok', T.ndiLive, rate);
  else show('#ndi', '', T.ndiIdle, fill(T.ndiIdleDetail, s.ndi.source));

  $('#startup').checked = s.startup;
}

function showConnection(c) {
  radio(c.mode === 'manual' ? 'manual' : 'auto').checked = true;
  $('#host').value = c.host;
  $('#port').value = c.port;
  $('#address').hidden = c.mode !== 'manual';
}

async function save(c) {
  const ok = await app.setConnection(c);
  $('#error').textContent = ok ? '' : T.badAddress;
  $('#error').hidden = ok;
}

(async () => {
  const { strings, state } = await app.start();
  T = strings;
  document.documentElement.lang = strings.lang;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = T[el.dataset.t];
  $('#connection').hidden = state.connection.mode === 'url';   // the address was given at launch
  $('#startupBox').hidden = !state.canStartup;
  showConnection(state.connection);
  render(state);
  app.onState(render);

  radio('auto').onchange = () => { $('#address').hidden = true; save({ mode: 'auto' }); };
  radio('manual').onchange = () => { $('#address').hidden = false; $('#host').focus(); };
  $('#address').onsubmit = (e) => { e.preventDefault(); save({ mode: 'manual', host: $('#host').value.trim(), port: Number($('#port').value) }); };
  $('#startup').onchange = (e) => app.setStartup(e.target.checked);
  $('#language').value = T.lang;
  $('#language').onchange = (e) => app.setLanguage(e.target.value);
  for (const name of ['look', 'reload', 'quit']) $('#' + name).onclick = () => app.action(name);
})();
