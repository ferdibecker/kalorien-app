// Kalorien – persönlicher Tracker. Reines JavaScript, kein Build-Schritt nötig.
// Daten bleiben im Browser (localStorage). Barcode-Daten: Open Food Facts.
// Foto-Schätzung: Claude API (eigener API-Schlüssel, in den Einstellungen).

import { DUCK, BEAR, AXOLOTL, sprite } from './sprites.js';

// Bei jeder Änderung erhöhen (zusammen mit VERSION in sw.js)
const APP_VERSION = 8;
document.documentElement.dataset.app = APP_VERSION;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round = (n, d = 0) => { const f = 10 ** d; return Math.round((Number(n) || 0) * f) / f; };
const fmt = (n) => round(n).toLocaleString('de-DE');
const fmt1 = (n) => round(n, 1).toLocaleString('de-DE');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------------------------------------------------------------- Konstanten
const MEALS = [
  { id: 'breakfast', name: 'Frühstück', color: '#fff1d6', ink: '#d98a00',
    icon: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v3M12 3v3"/>' },
  { id: 'lunch', name: 'Mittagessen', color: '#e2f5ea', ink: '#1f9d5c',
    icon: '<circle cx="12" cy="13" r="7"/><circle cx="12" cy="13" r="3.5"/><path d="M3 3v6M3 6h1"/>' },
  { id: 'dinner', name: 'Abendessen', color: '#e6ebff', ink: '#4a63d8',
    icon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>' },
  { id: 'snack', name: 'Snacks', color: '#ffe5ec', ink: '#d9466b',
    icon: '<path d="M12 7c-3-2-7 0-7 4.5S8 21 12 19c4 2 7-3 7-7.5S15 5 12 7z"/><path d="M12 7c0-2 1-3.5 3-4"/>' },
];
const MODELS = [
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6 – am genauesten', cost: 'ca. 3–6 Cent pro Schätzung' },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6 – ausgewogen', cost: 'ca. 1–3 Cent pro Schätzung' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 – am günstigsten', cost: 'unter 1 Cent pro Schätzung' },
];
const THEMES = [
  { id: 'gruen', name: 'Grün', a: '#e1eacd', b: '#c5d8a8' },
  { id: 'rosa', name: 'Rosa', a: '#f6e2dc', b: '#ebc6c2' },
  { id: 'braun', name: 'Braun', a: '#eee0cb', b: '#dcc3a2' },
  { id: 'rot', name: 'Rot', a: '#ee6f5b', b: '#cc4539' },
  { id: 'blau', name: 'Blau', a: '#6f9cf2', b: '#3f6fd8' },
];
const OFF_FIELDS = 'code,product_name,product_name_de,brands,nutriments,serving_quantity,serving_size,image_front_small_url,quantity';
const RING_LEN = 2 * Math.PI * 52;

// ---------------------------------------------------------------- Speicher
const KEY = 'kalorien.v1';
const DEFAULTS = {
  settings: { goal: 2000, split: { c: 50, p: 20, f: 30 }, via: 'chat', apiKey: '', model: 'claude-opus-5-6', photoCut: 'auto', theme: 'gruen', profile: null },
  days: {},      // 'YYYY-MM-DD' -> [Eintrag]
  products: {},  // Barcode -> Lebensmittel (Cache + selbst erfasste Produkte)
  recents: [],   // zuletzt gegessene Lebensmittel
};
let state = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') {
      const st = { ...structuredClone(DEFAULTS), ...s, settings: { ...DEFAULTS.settings, ...s.settings, split: { ...DEFAULTS.settings.split, ...s.settings?.split } } };
      if (!('via' in (s.settings || {}))) st.settings.via = st.settings.apiKey ? 'api' : 'chat'; // ältere Daten
      return st;
    }
  } catch { /* leer oder beschädigt */ }
  return structuredClone(DEFAULTS);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Speichern fehlgeschlagen – Speicher voll?'); }
}
navigator.storage?.persist?.().catch(() => {});

// ---------------------------------------------------------------- Datum
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
let current = today();

function dayLabel(s) {
  const diff = Math.round((parseYmd(s) - parseYmd(today())) / 864e5);
  if (diff === 0) return 'Heute';
  if (diff === -1) return 'Gestern';
  if (diff === 1) return 'Morgen';
  return parseYmd(s).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}
function defaultMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 14.5) return 'lunch';
  if (h >= 17.5 && h < 22) return 'dinner';
  return 'snack';
}

// ---------------------------------------------------------------- Berechnungen
const entriesOf = (d) => state.days[d] || [];
function totals(list) {
  return list.reduce((t, e) => ({ kcal: t.kcal + e.kcal, carbs: t.carbs + e.carbs, protein: t.protein + e.protein, fat: t.fat + e.fat }),
    { kcal: 0, carbs: 0, protein: 0, fat: 0 });
}
function macroGoals() {
  const { goal, split } = state.settings;
  return { carbs: goal * split.c / 100 / 4, protein: goal * split.p / 100 / 4, fat: goal * split.f / 100 / 9 };
}
// Ein Lebensmittel hat Basiswerte für eine Basismenge (100 g oder 1 Portion).
function valuesFor(food, amount) {
  const k = (Number(amount) || 0) / (food.baseAmount || 1);
  return { kcal: food.base.kcal * k, carbs: food.base.carbs * k, protein: food.base.protein * k, fat: food.base.fat * k };
}

// ---------------------------------------------------------------- Tagebuch
function render() {
  const list = entriesOf(current);
  const t = totals(list);
  const goal = state.settings.goal;
  const left = goal - t.kcal;

  $('#dateLabel').textContent = dayLabel(current);
  $('#eatenKcal').textContent = fmt(t.kcal);
  $('#goalKcal').textContent = fmt(goal);
  $('#leftKcal').textContent = fmt(Math.abs(left));
  $('#leftLabel').textContent = left >= 0 ? 'kcal übrig' : 'kcal zu viel';
  const ring = $('#ringFg');
  ring.style.strokeDasharray = RING_LEN;
  ring.style.strokeDashoffset = RING_LEN * (1 - Math.min(t.kcal / (goal || 1), 1));
  ring.classList.toggle('over', left < 0);

  const mg = macroGoals();
  $('#macros').innerHTML = [['Kohlenhydrate', t.carbs, mg.carbs], ['Eiweiß', t.protein, mg.protein], ['Fett', t.fat, mg.fat]]
    .map(([n, v, g]) => `<div class="macro">${n}<div class="bar"><i style="width:${Math.min(100, v / (g || 1) * 100)}%"></i></div><small>${fmt(v)} / ${fmt(g)} g</small></div>`).join('');

  $('#meals').innerHTML = MEALS.map((m) => {
    const es = list.filter((e) => e.meal === m.id);
    const mk = totals(es).kcal;
    return `<article class="card meal">
      <div class="meal-head">
        <div class="meal-icon" style="--mc:${m.color};color:${m.ink}"><svg viewBox="0 0 24 24">${m.icon}</svg></div>
        <div class="grow"><h3>${m.name}</h3><p>${es.length ? `${fmt(mk)} kcal` : 'Noch nichts eingetragen'}</p></div>
        <button class="add-btn" data-add="${m.id}" aria-label="${m.name} hinzufügen"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
      ${es.length ? `<ul class="entries">${es.map((e) => `<li><button class="entry" data-entry="${esc(e.id)}">
        <span class="grow"><b>${esc(e.name)}</b><small>${esc(amountText(e))}${e.src === 'foto' ? '<span class="src">Foto</span>' : e.src === 'text' ? '<span class="src">Geschätzt</span>' : ''}</small></span>
        <span class="kcal">${fmt(e.kcal)} kcal</span></button></li>`).join('')}</ul>` : ''}
    </article>`;
  }).join('');

  renderWeek();
}
function amountText(e) {
  const parts = [];
  if (e.brand) parts.push(e.brand);
  if (e.unit === 'Portion') parts.push(`${fmt1(e.amount)} ${e.amount == 1 ? 'Portion' : 'Portionen'}`);
  else if (e.amount) parts.push(`${fmt(e.amount)} ${e.unit || 'g'}`);
  return parts.join(' · ');
}
function renderWeek() {
  const days = Array.from({ length: 7 }, (_, i) => addDays(current, i - 6));
  const vals = days.map((d) => totals(entriesOf(d)).kcal);
  const goal = state.settings.goal;
  const max = Math.max(goal * 1.2, ...vals, 1);
  const h = 104; // Höhe der Balkenfläche in px (130 minus Beschriftung)
  $('#weekBars').innerHTML = days.map((d, i) => `<div class="wb ${d === current ? 'today' : ''}" title="${fmt(vals[i])} kcal">
      <div class="col ${vals[i] > goal ? 'over' : ''}" style="height:${vals[i] / max * h}px"></div>
      <span>${parseYmd(d).toLocaleDateString('de-DE', { weekday: 'narrow' })}</span></div>`).join('')
    + `<div class="goal-line" style="bottom:${goal / max * h + 22}px"></div>`;
}

// ---------------------------------------------------------------- Einträge
function addEntry(food, amount, meal, src) {
  const v = valuesFor(food, amount);
  const e = {
    id: uid(), meal, name: food.name, brand: food.brand || '', code: food.code || '', img: food.img || '',
    unit: food.unit || 'g', amount: Number(amount) || 0, base: food.base, baseAmount: food.baseAmount,
    ...v, src: src || food.src || 'manuell', ts: Date.now(),
  };
  (state.days[current] ||= []).push(e);
  remember(food, e.amount);
  save();
  render();
  return e;
}
function remember(food, amount) {
  const key = food.code || `${food.name}|${food.brand || ''}`.toLowerCase();
  state.recents = [{ ...food, key, lastAmount: amount }, ...state.recents.filter((r) => r.key !== key)].slice(0, 30);
}
function entryById(id) { return entriesOf(current).find((e) => e.id === id); }

// ---------------------------------------------------------------- Ebenen (Sheets/Screens) + Zurück-Taste
const layers = [];
// Verlaufseinträge aus einem früheren Laden der Seite (z. B. nach Neustart durch iOS) zählen nicht
const SID = Math.random().toString(36).slice(2);
history.replaceState({ depth: 0, sid: SID }, '');
function pushLayer(close) {
  layers.push(close);
  history.pushState({ depth: layers.length, sid: SID }, '');
}
function back(n = 1) { if (layers.length) history.go(-Math.min(n, layers.length)); }
addEventListener('popstate', (e) => {
  const target = e.state?.sid === SID ? e.state.depth : 0;
  while (layers.length > target) layers.pop()();
});

// ---------------------------------------------------------------- Bottom Sheet
const sheet = $('#sheet'), backdrop = $('#sheetBackdrop');
let sheetOpen = false;
function openSheet(html) {
  $('#sheetBody').innerHTML = html;
  if (!sheetOpen) {
    sheetOpen = true;
    sheet.style.transform = sheet.style.transition = backdrop.style.opacity = backdrop.style.transition = '';
    sheet.hidden = backdrop.hidden = false;
    pauseScan();
    pushLayer(() => {
      sheetOpen = false;
      sheet.hidden = backdrop.hidden = true;
      $('#sheetBody').innerHTML = '';
      resumeScan();
    });
  }
  sheet.scrollTop = 0;
  return $('#sheetBody');
}
backdrop.addEventListener('click', () => back());

// Sheet nach unten wegziehen: am Griff jederzeit, im Inhalt nur, wenn ganz nach oben gescrollt
(() => {
  let startY = 0, startX = 0, lastY = 0, lastT = 0, speed = 0, dy = 0, mode = null; // mode: null | 'drag' | 'scroll'
  const setY = (y, anim) => {
    sheet.style.transition = anim ? 'transform .22s cubic-bezier(.3,.7,.2,1)' : 'none';
    backdrop.style.transition = anim ? 'opacity .22s' : 'none';
    sheet.style.transform = y ? `translateY(${y}px)` : '';
    backdrop.style.opacity = y ? String(Math.max(0, 1 - y / (sheet.offsetHeight || 1))) : '';
  };
  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { mode = 'scroll'; return; }
    startY = lastY = e.touches[0].clientY; startX = e.touches[0].clientX; lastT = e.timeStamp;
    dy = 0; speed = 0;
    mode = e.target.closest('.grabber') ? 'drag' : null;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (mode === 'scroll') return;
    const y = e.touches[0].clientY, x = e.touches[0].clientX;
    if (mode === null) {
      const down = y - startY, side = Math.abs(x - startX);
      if (sheet.scrollTop <= 0 && down > 0 && down >= side) mode = 'drag';
      else if (Math.abs(down) > 4 || side > 4) { mode = 'scroll'; return; }
      else return;
    }
    if (e.cancelable) e.preventDefault(); // kein Gummiband-Scrollen während des Ziehens
    const dt = e.timeStamp - lastT;
    if (dt > 0) speed = (y - lastY) / dt;
    lastY = y; lastT = e.timeStamp;
    dy = Math.max(0, y - startY);
    setY(dy, false);
  }, { passive: false });
  const end = () => {
    if (mode !== 'drag') { mode = null; return; }
    mode = null;
    if (dy > Math.min(140, sheet.offsetHeight * 0.3) || (speed > 0.6 && dy > 30)) {
      setY(sheet.offsetHeight, true);
      setTimeout(() => back(), 200);
    } else setY(0, true);
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
})();

// ---------------------------------------------------------------- Toast
let toastTimer;
function toast(text, action) {
  const t = $('#toast');
  t.innerHTML = esc(text) + (action ? ` <button style="color:#8fe0b3;font-weight:900;margin-left:8px;min-height:32px">${esc(action.label)}</button>` : '');
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { action.run(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), action ? 5000 : 2600);
}

// ---------------------------------------------------------------- Lebensmittel-Sheet (Produkt / Eintrag bearbeiten)
function mealOptions(sel) {
  return MEALS.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${m.name}</option>`).join('');
}
function showFood(food, opts = {}) {
  const { entry, meal = addMeal(), note } = opts;
  const unit = food.unit || 'g';
  const isPortion = unit === 'Portion';
  const startAmount = entry ? entry.amount : (food.lastAmount || (isPortion ? 1 : (food.serving || 100)));
  const quick = isPortion ? [[0.5, '½'], [1, '1'], [2, '2']] :
    [...(food.serving ? [[food.serving, `1 Portion (${fmt(food.serving)} ${unit})`]] : []), [100, `100 ${unit}`], ...(food.packSize && food.packSize !== food.serving && food.packSize !== 100 ? [[food.packSize, `Packung (${fmt(food.packSize)} ${unit})`]] : [])];

  const body = openSheet(`
    <div class="prod-head">
      ${food.img ? `<img src="${esc(food.img)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div><h2>${esc(food.name)}</h2><p class="sub" style="margin:0">${esc(food.brand || (food.src === 'foto' ? 'Geschätzt per Foto' : food.src === 'text' ? 'Geschätzt von Claude' : ''))}</p></div>
    </div>
    ${note ? `<p class="note">${esc(note)}</p>` : ''}
    <div class="big-kcal"><b id="fKcal">0</b><span>kcal</span></div>
    <div class="mac-row">
      <div class="c"><b id="fC">0</b><small>Kohlenh.</small></div>
      <div class="p"><b id="fP">0</b><small>Eiweiß</small></div>
      <div class="f"><b id="fF">0</b><small>Fett</small></div>
    </div>
    <p class="per100">${isPortion ? 'Pro Portion' : `Pro 100 ${unit}`}: ${fmt(food.base.kcal * (isPortion ? 1 : 100 / food.baseAmount))} kcal</p>
    <div class="amount">
      <label>Menge (${isPortion ? 'Portionen' : unit})<input id="fAmount" type="number" inputmode="decimal" min="0" step="any" value="${round(startAmount, 1)}"></label>
      <select id="fMeal" class="field" aria-label="Mahlzeit" style="min-width:150px">${mealOptions(entry ? entry.meal : meal)}</select>
    </div>
    <div class="quick">${quick.map(([a, l]) => `<button class="chip" data-amt="${a}">${esc(l)}</button>`).join('')}</div>
    <div class="actions">
      <button class="btn primary wide" id="fSave">${entry ? 'Speichern' : 'Hinzufügen'}</button>
      ${entry ? '<button class="btn wide danger" id="fDelete">Löschen</button>' : ''}
    </div>`);

  const amt = $('#fAmount', body);
  const update = () => {
    const v = valuesFor(food, num(amt.value) || 0);
    $('#fKcal', body).textContent = fmt(v.kcal);
    $('#fC', body).textContent = fmt1(v.carbs) + ' g';
    $('#fP', body).textContent = fmt1(v.protein) + ' g';
    $('#fF', body).textContent = fmt1(v.fat) + ' g';
  };
  amt.addEventListener('input', update);
  $$('[data-amt]', body).forEach((b) => b.addEventListener('click', () => { amt.value = b.dataset.amt; update(); }));
  update();

  $('#fSave', body).addEventListener('click', () => {
    const a = num(amt.value);
    if (!a || a <= 0) { amt.focus(); return; }
    const m = $('#fMeal', body).value;
    if (entry) {
      Object.assign(entry, { amount: a, meal: m, ...valuesFor(food, a) });
      save(); render(); back();
      toast('Gespeichert');
    } else {
      addEntry(food, a, m, food.src);
      back(layers.length); // Sheet und Scanner schließen → zurück zum Tagebuch
      toast(`${food.name} hinzugefügt`);
    }
  });
  $('#fDelete', body)?.addEventListener('click', () => {
    const list = state.days[current];
    const idx = list.indexOf(entry);
    list.splice(idx, 1);
    save(); render(); back();
    toast('Eintrag gelöscht', { label: 'Rückgängig', run: () => { list.splice(idx, 0, entry); save(); render(); } });
  });
}
function editEntry(id) {
  const e = entryById(id);
  if (!e) return;
  const food = { name: e.name, brand: e.brand, img: e.img, code: e.code, unit: e.unit, src: e.src,
    base: e.base || { kcal: e.kcal, carbs: e.carbs, protein: e.protein, fat: e.fat },
    baseAmount: e.baseAmount || e.amount || 1 };
  showFood(food, { entry: e });
}

// ---------------------------------------------------------------- Open Food Facts
function foodFromOFF(p) {
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g) / 4.184; // kJ → kcal
  if (kcal == null) return null;
  const qty = String(p.quantity || '');
  const unit = /\bm?l\b|ml/i.test(qty) && !/\bg\b/i.test(qty) ? 'ml' : 'g';
  const pack = num((qty.match(/([\d.,]+)\s*(g|ml)\b/i) || [])[1]);
  return {
    code: String(p.code || ''),
    name: (p.product_name_de || p.product_name || 'Unbekanntes Produkt').trim(),
    brand: String(p.brands || '').split(',')[0].trim(),
    img: p.image_front_small_url || '',
    unit, baseAmount: 100,
    base: { kcal, carbs: num(n.carbohydrates_100g) || 0, protein: num(n.proteins_100g) || 0, fat: num(n.fat_100g) || 0 },
    serving: num(p.serving_quantity) || null,
    packSize: pack || null,
    src: 'barcode',
  };
}
async function fetchJson(url, signal) {
  const r = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

let pendingCode = ''; // Barcode, für den gerade eine Nährwerttabelle fotografiert wird
async function lookupBarcode(raw) {
  const code = String(raw).replace(/\D/g, '');
  if (code.length < 6) { toast('Ungültiger Code'); return; }
  if (navigator.vibrate) navigator.vibrate(40);
  const cached = state.products[code];
  if (cached) { showFood(cached); return; }

  const body = openSheet(`<div class="loading">${sprite(AXOLOTL, 'load')}Suche Produkt ${esc(code)} …</div>`);
  let food = null, found = false, failed = false;
  try {
    const j = await fetchJson(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
    if (j && j.status === 1 && j.product) { found = true; food = foodFromOFF({ code, ...j.product }); }
  } catch { failed = true; }
  if (!sheetOpen || !body.isConnected) return; // inzwischen geschlossen

  if (food) {
    state.products[code] = food; save();
    showFood(food);
    return;
  }
  pendingCode = code;
  openSheet(`
    <h2>${failed ? 'Keine Verbindung' : found ? 'Keine Nährwerte hinterlegt' : 'Produkt nicht gefunden'}</h2>
    <p class="sub">${failed ? 'Open Food Facts ist gerade nicht erreichbar.' : `Code ${esc(code)} ${found ? 'ist bekannt, aber ohne Kalorienangabe.' : 'ist nicht in der Datenbank.'}`}
    Fotografiere die Nährwerttabelle – die App liest sie aus und merkt sich das Produkt für den nächsten Scan.</p>
    <div class="actions">
      <button class="btn primary wide" id="nfLabel">Nährwerttabelle fotografieren</button>
      <button class="btn wide" id="nfManual">Manuell eingeben</button>
      <button class="btn wide" id="nfAgain">Erneut scannen</button>
    </div>`);
  $('#nfLabel').onclick = () => { back(); setMode('photo'); setPhotoKind('label'); };
  $('#nfManual').onclick = () => { back(); setMode('manual'); };
  $('#nfAgain').onclick = () => { pendingCode = ''; back(); };
}

// ---------------------------------------------------------------- Suche
let searchAbort, searchTimer;
function renderSearch(q) {
  const list = $('#searchList');
  const raw = q.trim().replace(/\s+/g, ' ');
  q = raw.toLowerCase();
  const local = [...state.recents, ...Object.values(state.products)]
    .filter((f, i, a) => a.findIndex((x) => (x.code || x.name) === (f.code || f.name)) === i)
    .filter((f) => !q || `${f.name} ${f.brand}`.toLowerCase().includes(q))
    .slice(0, q ? 8 : 15);
  const html = (title, items) => items.length ? `<div class="list-label">${title}</div>` + items.map((f, i) => `
    <button class="list-item" data-pick="${title}:${i}">
      ${f.img ? `<img src="${esc(f.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ph"></span>'}
      <span class="grow"><b>${esc(f.name)}</b><small>${esc([f.brand, `${fmt(f.base.kcal * (f.unit === 'Portion' ? 1 : 100 / f.baseAmount))} kcal ${f.unit === 'Portion' ? 'pro Portion' : `/ 100 ${f.unit}`}`].filter(Boolean).join(' · '))}</small></span>
    </button>`).join('') : '';
  const ai = raw.length >= 2 ? `<button class="ai-est" id="aiEst">
      <span class="ai-ic">${sprite(AXOLOTL)}</span>
      <span class="grow"><b>„${esc(cap(raw))}“ ${state.settings.via === 'api' ? 'schätzen lassen' : 'im Claude-Chat schätzen'}</b><small>${state.settings.via === 'api' ? 'Claude schätzt die Kalorien' : 'Über dein Claude-Abo, ohne Extrakosten'}</small></span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : '';
  list.innerHTML = ai + (html(q ? 'Meine Lebensmittel' : 'Zuletzt gegessen', local) || (q ? '' : '<p class="empty">Hier erscheinen deine zuletzt gegessenen Lebensmittel. Du kannst auch einfach eintippen, was du gegessen hast, z. B. „Frischkäsebrot“, und Claude schätzt die Kalorien.</p>'));
  list._raw = raw;
  list._local = local;
  list._remote = [];
  clearTimeout(searchTimer);
  searchAbort?.abort();
  if (q.length < 3) return;
  list.insertAdjacentHTML('beforeend', '<div class="loading" id="sLoading"><div class="spinner"></div></div>');
  searchTimer = setTimeout(async () => {
    searchAbort = new AbortController();
    try {
      const j = await fetchJson(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&lc=de&fields=${OFF_FIELDS}`, searchAbort.signal);
      const remote = (j.products || []).map(foodFromOFF).filter(Boolean);
      list._remote = remote;
      $('#sLoading')?.remove();
      list.insertAdjacentHTML('beforeend', html('Open Food Facts', remote) || '<p class="empty">Nichts in Open Food Facts gefunden. Lass es oben von Claude schätzen.</p>');
    } catch (err) {
      if (err.name === 'AbortError') return;
      $('#sLoading')?.remove();
      list.insertAdjacentHTML('beforeend', '<p class="empty">Suche gerade nicht möglich (keine Verbindung?).</p>');
    }
  }, 450);
}
$('#searchInput').addEventListener('input', (e) => renderSearch(e.target.value));
$('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('#searchList').addEventListener('click', (e) => {
  if (e.target.closest('#aiEst')) {
    const t = $('#searchList')._raw;
    if (state.settings.via === 'api') estimate('text', t); else startHandoff('text', t);
    return;
  }
  const b = e.target.closest('[data-pick]');
  if (!b) return;
  const [src, i] = b.dataset.pick.split(':');
  const list = $('#searchList');
  const food = (src === 'Open Food Facts' ? list._remote : list._local)[+i];
  if (food) { if (food.code && src === 'Open Food Facts') { state.products[food.code] = food; save(); } showFood(food); }
});

// ---------------------------------------------------------------- Manuell
$('#manualForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const grams = num($('#mGrams').value);
  const food = {
    name: $('#mName').value.trim() || 'Eigener Eintrag', brand: '', src: 'manuell',
    unit: grams ? 'g' : 'Portion', baseAmount: grams || 1,
    base: { kcal: num($('#mKcal').value) || 0, carbs: num($('#mCarbs').value) || 0, protein: num($('#mProtein').value) || 0, fat: num($('#mFat').value) || 0 },
  };
  if (pendingCode) { food.code = pendingCode; state.products[pendingCode] = { ...food }; pendingCode = ''; }
  addEntry(food, grams || 1, addMeal(), 'manuell');
  e.target.reset();
  back(layers.length);
  toast(`${food.name} hinzugefügt`);
});

// ---------------------------------------------------------------- Hinzufügen-Screen & Kamera
const addScreen = $('#addScreen'), video = $('#video');
let mode = 'barcode', photoKind = 'meal', stream = null, scanning = false, scanBusy = false, scanTimer = null, decoder = null;
let lastCode = '', ignoreUntil = 0; // verhindert, dass derselbe Code sofort wieder erkannt wird
const addMeal = () => $('#addMeal').value;

$('#addMeal').innerHTML = mealOptions('snack');
function openAdd(meal, startMode = 'barcode') {
  $('#addMeal').value = meal || defaultMeal();
  addScreen.hidden = false;
  document.body.style.overflow = 'hidden';
  pushLayer(() => {
    addScreen.hidden = true;
    document.body.style.overflow = '';
    stopCam();
    pendingCode = '';
  });
  setMode(startMode);
}
$('#closeAdd').addEventListener('click', () => back());

function setMode(m) {
  mode = m;
  $$('.modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $$('.mode-body').forEach((el) => (el.hidden = el.dataset.for !== m));
  const viaChat = state.settings.via !== 'api';
  const cam = m === 'barcode' || (m === 'photo' && !viaChat);
  $('.shutter-row').hidden = viaChat;
  $('#photoChat').hidden = !viaChat;
  $('#photoChatText').textContent = photoKind === 'label'
    ? 'Fotografiere die Nährwerttabelle direkt im Claude-Chat. Die App öffnet den Chat mit fertiger Frage, Claude liest die Werte über dein Abo ab.'
    : 'Fotografiere dein Essen direkt im Claude-Chat. Die App öffnet den Chat mit fertiger Frage, Claude schätzt über dein Abo.';
  $('#photoChatGo').textContent = photoKind === 'label' ? 'Nährwerttabelle im Chat fotografieren' : 'Essen im Chat fotografieren';
  $('.cam').hidden = !cam;
  addScreen.classList.toggle('nocam', !cam);
  $('.add-panel').classList.toggle('tall', !cam);
  $('#frame').classList.toggle('photo', m === 'photo');
  $('#laser').hidden = m !== 'barcode';
  $('#camHint').textContent = m === 'barcode' ? 'Halte den Strichcode in den Rahmen'
    : photoKind === 'label' ? 'Nährwerttabelle gut lesbar fotografieren' : 'Fotografiere dein Essen von schräg oben';
  if (cam) { startCam(); } else { stopCam(); }
  if (m === 'barcode') startScan(); else stopScan();
  if (m === 'search') { renderSearch($('#searchInput').value); }
  if (m === 'manual' && pendingCode) $('#mName').placeholder = `Produkt ${pendingCode}`;
}
$$('.modes button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
function setPhotoKind(k) {
  photoKind = k;
  $$('.photo-kind .chip').forEach((c) => c.classList.toggle('on', c.dataset.kind === k));
  setMode('photo');
}
$$('.photo-kind .chip').forEach((c) => c.addEventListener('click', () => setPhotoKind(c.dataset.kind)));
$('#photoChatGo').addEventListener('click', () => startHandoff(photoKind === 'label' ? 'label' : 'meal'));

function camMsg(text) { const m = $('#camMsg'); m.textContent = text || ''; m.hidden = !text; }
async function startCam() {
  if (stream) return;
  camMsg('');
  if (!navigator.mediaDevices?.getUserMedia) { camMsg('Kamera wird hier nicht unterstützt. Nutze „Barcode aus Foto lesen“ oder die Galerie.'); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (addScreen.hidden || !(mode === 'barcode' || mode === 'photo')) { stopCam(); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities?.() || {};
    $('#torchBtn').hidden = !caps.torch;
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  } catch (err) {
    stream = null;
    camMsg(err.name === 'NotAllowedError'
      ? 'Kein Kamerazugriff. Erlaube die Kamera in den Browser-Einstellungen – oder nutze die Galerie.'
      : 'Kamera konnte nicht gestartet werden. Nutze die Galerie oder gib den Code ein.');
  }
}
function stopCam() {
  stopScan();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  $('#torchBtn').hidden = true;
  $('#torchBtn').classList.remove('on');
}
$('#torchBtn').addEventListener('click', async () => {
  const track = stream?.getVideoTracks()[0];
  if (!track) return;
  const on = !$('#torchBtn').classList.contains('on');
  try { await track.applyConstraints({ advanced: [{ torch: on }] }); $('#torchBtn').classList.toggle('on', on); } catch { /* nicht unterstützt */ }
});

// Barcode-Erkennung: native BarcodeDetector-API (Android/Chrome), sonst ZXing (iPhone/Safari, Firefox).
async function getDecoder() {
  if (decoder) return decoder;
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  if ('BarcodeDetector' in window) {
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      if (supported.includes('ean_13')) {
        const bd = new BarcodeDetector({ formats: formats.filter((f) => supported.includes(f)) });
        decoder = async (src) => (await bd.detect(src))[0]?.rawValue || null;
        return decoder;
      }
    } catch { /* weiter mit ZXing */ }
  }
  const Z = await import('./vendor/zxing.js');
  const reader = new Z.MultiFormatReader();
  const hints = new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  decoder = async (src, crop = true) => {
    const sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return null;
    // Beim Live-Bild nur den mittleren Bereich auswerten (schneller, weniger Störungen)
    const cw = crop ? sw * 0.85 : sw, ch = crop ? sh * 0.6 : sh;
    const scale = Math.min(1, 1280 / cw);
    canvas.width = Math.round(cw * scale); canvas.height = Math.round(ch * scale);
    ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const lum = new Uint8ClampedArray(canvas.width * canvas.height);
    for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    try {
      const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, canvas.width, canvas.height, canvas.width, canvas.height, 0, 0)));
      return reader.decodeWithState(bmp).getText();
    } catch { return null; }
    finally { reader.reset(); }
  };
  return decoder;
}
function startScan() {
  if (scanning) return;
  scanning = true;
  $('#frame').classList.remove('hit');
  const tick = async () => {
    if (!scanning) return;
    if (!scanBusy && !sheetOpen && video.readyState >= 2) {
      scanBusy = true;
      try {
        const dec = await getDecoder();
        const code = await dec(video);
        if (code && scanning && !sheetOpen && !(code === lastCode && Date.now() < ignoreUntil)) {
          lastCode = code;
          $('#frame').classList.add('hit');
          lookupBarcode(code);
        }
      } catch { /* nächster Versuch */ }
      scanBusy = false;
    }
    scanTimer = setTimeout(tick, 180);
  };
  tick();
}
function stopScan() { scanning = false; clearTimeout(scanTimer); }
function pauseScan() { /* Scan-Schleife pausiert automatisch, solange ein Sheet offen ist */ }
function resumeScan() { $('#frame').classList.remove('hit'); ignoreUntil = Date.now() + 3000; }

$('#codeGo').addEventListener('click', () => lookupBarcode($('#codeInput').value));
$('#codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') lookupBarcode(e.target.value); });
$('#barcodeFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const dec = await getDecoder();
    const code = await dec(bmp, false);
    if (code) lookupBarcode(code); else toast('Kein Strichcode erkannt');
  } catch { toast('Bild konnte nicht gelesen werden'); }
});

// ---------------------------------------------------------------- Fotos → Claude
async function toJpeg(src, max = 1280) {
  const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
  const s = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
$('#shutter').addEventListener('click', async () => {
  if (!stream || video.readyState < 2) { toast('Kamera nicht bereit – nutze die Galerie'); return; }
  const img = await toJpeg(video);
  analyzePhoto(img);
});
$('#photoFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { analyzePhoto(await toJpeg(await createImageBitmap(file))); }
  catch { toast('Bild konnte nicht gelesen werden'); }
});

const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Kurzer deutscher Name der Komponente' },
          grams: { type: 'number', description: 'Geschätzte Menge in Gramm (Getränke in ml)' },
          kcal: { type: 'number' }, carbs_g: { type: 'number' }, protein_g: { type: 'number' }, fat_g: { type: 'number' },
        },
        required: ['name', 'grams', 'kcal', 'carbs_g', 'protein_g', 'fat_g'],
        additionalProperties: false,
      },
    },
    confidence: { type: 'string', enum: ['hoch', 'mittel', 'niedrig'] },
    notes: { type: 'string', description: 'Ein bis zwei kurze Sätze: Annahmen oder was die Schätzung unsicher macht' },
    questions: {
      type: 'array',
      description: '0 bis 3 Rückfragen, die die Schätzung deutlich genauer machen würden',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'Kurze Frage auf Deutsch, max. 8 Wörter' },
          options: { type: 'array', items: { type: 'string' }, description: '2 bis 4 kurze Antworten, je max. 3 Wörter' },
        },
        required: ['question', 'options'],
        additionalProperties: false,
      },
    },
  },
  required: ['items', 'confidence', 'notes', 'questions'],
  additionalProperties: false,
};
const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'true, wenn eine Nährwerttabelle lesbar ist' },
    product_name: { type: 'string' },
    brand: { type: 'string' },
    unit: { type: 'string', enum: ['g', 'ml'] },
    kcal_per_100: { type: 'number' }, carbs_per_100: { type: 'number' }, protein_per_100: { type: 'number' }, fat_per_100: { type: 'number' },
    serving_size: { type: 'number', description: 'Portionsgröße in g/ml, 0 wenn nicht angegeben' },
    notes: { type: 'string' },
  },
  required: ['found', 'product_name', 'brand', 'unit', 'kcal_per_100', 'carbs_per_100', 'protein_per_100', 'fat_per_100', 'serving_size', 'notes'],
  additionalProperties: false,
};
const MEAL_SYSTEM = `Du bist ein erfahrener Ernährungsberater und schätzt die Nährwerte von Mahlzeiten anhand von Fotos oder kurzen Beschreibungen.
- Zerlege die Mahlzeit in ihre sichtbaren Komponenten (z. B. Beilage, Fleisch/Fisch, Gemüse, Soße, Getränk) und schätze jede einzeln.
- Schätze die Mengen in Gramm anhand von Teller- und Besteckgröße, Verpackungen und typischen Portionsgrößen in Deutschland.
- Rechne versteckte Kalorien realistisch ein: Bratöl, Butter, Dressing, Soßen, Zucker in Getränken. Unterschätze nicht.
- Nutze typische Nährwerte aus deutschen Nährwertdatenbanken (z. B. BLS) und gängige Rezepturen.
- Wenn die Person Zusatzinfos gibt, haben diese Vorrang vor deinem Eindruck vom Foto.
- Ist kein Essen zu sehen, gib eine leere Liste zurück und sag es in notes.
- Ohne Foto (nur Beschreibung, z. B. "Frischkäsebrot"): zerlege es in die typischen Zutaten (z. B. Brot, Frischkäse), gehe von einer üblichen Portion in Deutschland aus und nenne deine Annahme kurz in notes. Frage nach Menge oder Anzahl, wenn sie nicht genannt ist und die Kalorien stark verändert (z. B. Anzahl Scheiben, Brotsorte). Ist die Beschreibung kein Essen oder Getränk, gib eine leere Liste zurück.
Rückfragen:
- Stelle 0 bis 3 kurze Rückfragen, aber nur zu Dingen, die auf dem Foto bzw. aus der Beschreibung nicht sicher hervorgehen und die Kalorien deutlich verändern: Portionsgröße, Zubereitung (Öl, Butter, frittiert), Art der Soße oder des Dressings, Vollfett oder fettarm, gesüßt oder ungesüßt, versteckte Zutaten (Käse, Speck, Nüsse), Getränk.
- Jede Frage hat 2 bis 4 Antworten zum Antippen, kurz und eindeutig (z. B. "klein", "normal", "groß").
- Ist alles gut erkennbar, stelle keine Fragen. Deine Schätzung gilt bis dahin für die wahrscheinlichste Antwort.
- Hat die Person deine Rückfragen schon beantwortet, passe deine Schätzung an die Antworten an und stelle keine neuen Fragen.
Antworte auf Deutsch, Namen kurz (max. 4 Wörter).`;
const LABEL_SYSTEM = `Du liest Nährwerttabellen von Lebensmittelverpackungen ab.
- Gib die Werte pro 100 g bzw. 100 ml zurück (Brennwert in kcal; steht nur kJ da, rechne kJ / 4,184).
- Stehen nur Werte pro Portion da und ist die Portionsgröße angegeben, rechne auf 100 g/ml um.
- Erkenne, wenn möglich, Produktname und Marke von der Verpackung, sonst leere Zeichenkette.
- Ist keine Nährwerttabelle lesbar, setze found auf false, alle Zahlen auf 0 und erkläre es kurz in notes.`;

let estimateRun = 0;
// kind: 'meal' (Essensfoto), 'label' (Nährwerttabelle), 'text' (Beschreibung ohne Foto)
async function askClaude(kind, input, ctx = {}) {
  const { hint = '', answers = [], prev = null } = ctx;
  const { apiKey, model } = state.settings;
  const { Anthropic, betaJSONSchemaOutputFormat } = await import('./vendor/anthropic.js');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  let text = 'Lies die Nährwerte von dieser Verpackung ab.';
  if (kind !== 'label') {
    text = kind === 'text'
      ? `Ich habe gegessen: ${input}\nSchätze die Nährwerte. Es gibt kein Foto.`
      : 'Schätze die Nährwerte dieser Mahlzeit.';
    if (prev) text += `\nDeine erste Schätzung war: ${JSON.stringify(prev.items.map(({ name, grams, kcal }) => ({ name, grams, kcal })))}`;
    if (answers.length) text += '\nMeine Antworten auf deine Rückfragen:\n' + answers.map((a) => `- ${a.question} → ${a.answer}`).join('\n');
    if (hint) text += `\nZusatzinfo von mir: ${hint}`;
  }
  const params = {
    model,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: betaJSONSchemaOutputFormat(kind === 'label' ? LABEL_SCHEMA : MEAL_SCHEMA) },
    system: kind === 'label' ? LABEL_SYSTEM : MEAL_SYSTEM,
    messages: [{ role: 'user', content: [
      ...(kind === 'text' ? [] : [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: input.split(',')[1] } }]),
      { type: 'text', text },
    ] }],
  };
  // Lehnt ein Modell aus Sicherheitsgründen ab, springt serverseitig automatisch ein anderes ein (nicht für Haiku verfügbar).
  if (!model.startsWith('claude-haiku')) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
  try {
    const res = await client.beta.messages.parse(params);
    if (res.stop_reason === 'refusal') throw new Error(kind === 'text' ? 'Claude hat die Anfrage abgelehnt. Versuch eine andere Beschreibung.' : 'Claude hat die Anfrage abgelehnt. Versuch ein anderes Foto.');
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new Error('Die Antwort war unvollständig. Bitte nochmal versuchen.');
    return res.parsed_output;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error('API-Schlüssel ungültig. Prüfe ihn in den Einstellungen.');
    if (err instanceof Anthropic.PermissionDeniedError) throw new Error('Kein Zugriff auf dieses Modell mit deinem Schlüssel. Wähle in den Einstellungen ein anderes.');
    if (err instanceof Anthropic.RateLimitError) throw new Error('Zu viele Anfragen – warte kurz und versuch es nochmal.');
    if (err instanceof Anthropic.APIConnectionError) throw new Error('Keine Verbindung zur Claude API.');
    if (err instanceof Anthropic.APIError) throw new Error(`Claude API: ${err.message}`);
    throw err;
  }
}

function needKey(kind, input) {
  if (state.settings.apiKey) return false;
  openSheet(`<h2>API-Schlüssel fehlt</h2>
    <p class="sub">Direkt in der App schätzen geht nur mit einem Claude API-Schlüssel (kostet extra). Ohne Schlüssel schätzt Claude im normalen Chat über dein Abo.</p>
    <div class="actions"><button class="btn primary wide" id="goChat">Im Claude-Chat schätzen</button>
      <button class="btn wide" id="goSettings">API-Schlüssel eintragen</button></div>`);
  $('#goSettings').onclick = () => openSettings(); // ersetzt den Inhalt des offenen Sheets
  $('#goChat').onclick = () => {
    state.settings.via = 'chat'; save();
    if (!addScreen.hidden && mode === 'photo') setMode('photo');
    startHandoff(kind === 'text' ? 'text' : kind, kind === 'text' ? input : '');
  };
  return true;
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const textThumb = () => `<div class="photo-thumb text-thumb">${sprite(AXOLOTL)}</div>`;
// Kopf eines Schätz-Sheets: großes Foto, kleines Foto oder (bei Text) Axolotl-Kachel mit der Beschreibung
function estHead(kind, input, small) {
  if (kind === 'text') return `<div class="est-head">${textThumb()}<div><h2>${esc(cap(input))}</h2><p class="sub" style="margin:0">Schätzung ohne Foto</p></div></div>`;
  return small ? `<img class="photo-thumb" src="${input}" alt="">` : `<img class="photo-prev" src="${input}" alt="Aufgenommenes Foto">`;
}

// Foto analysieren (Essen oder Nährwerttabelle, je nach gewähltem Foto-Typ)
function analyzePhoto(dataUrl, ctx = {}) { return estimate(photoKind === 'label' ? 'label' : 'meal', dataUrl, ctx); }

async function estimate(kind, input, ctx = {}) {
  if (needKey(kind, input)) return;
  const run = ++estimateRun;
  const refine = !!(ctx.answers?.length || ctx.hint);
  const body = openSheet(`${estHead(kind, input)}
    <div class="loading">${sprite(AXOLOTL, 'load')}${kind === 'label' ? 'Lese Nährwerttabelle …' : refine ? 'Schätze genauer …' : 'Schätze Kalorien …'}</div>`);
  try {
    const out = await askClaude(kind, input, ctx);
    if (!body.isConnected || run !== estimateRun) return;
    if (kind === 'label') showLabelResult(out, input); else showMealResult(out, kind, input, ctx);
  } catch (err) {
    if (!body.isConnected || run !== estimateRun) return;
    openSheet(`${estHead(kind, input)}<div class="err">${esc(err.message || 'Unbekannter Fehler')}</div>
      <div class="actions"><button class="btn primary wide" id="retry">Nochmal versuchen</button></div>`);
    $('#retry').onclick = () => estimate(kind, input, ctx);
  }
}

function showLabelResult(out, dataUrl) {
  if (!out.found || !(out.kcal_per_100 > 0)) {
    openSheet(`<img class="photo-prev" src="${dataUrl}" alt=""><h2>Keine Tabelle erkannt</h2>
      <p class="sub">${esc(out.notes || 'Versuch es mit einem schärferen Foto der Nährwerttabelle.')}</p>
      <div class="actions"><button class="btn primary wide" id="again">Neues Foto</button></div>`);
    $('#again').onclick = () => back();
    return;
  }
  const food = {
    name: out.product_name || (pendingCode ? `Produkt ${pendingCode}` : 'Produkt'), brand: out.brand || '',
    unit: out.unit || 'g', baseAmount: 100, src: 'etikett',
    base: { kcal: out.kcal_per_100, carbs: out.carbs_per_100, protein: out.protein_per_100, fat: out.fat_per_100 },
    serving: out.serving_size > 0 ? out.serving_size : null,
  };
  let note = 'Werte von der Verpackung abgelesen – kurz prüfen.';
  if (pendingCode) {
    food.code = pendingCode;
    state.products[pendingCode] = food; save();
    note += ' Beim nächsten Scan ist das Produkt sofort da.';
    pendingCode = '';
  }
  showFood(food, { note });
}

// Abzug für Foto-Schätzungen (nur Mahlzeit-Fotos, nicht Barcode oder abgelesene Nährwerttabellen).
// 'auto': je unsicherer die Schätzung, desto mehr wird abgezogen.
const CUT_BY_CONFIDENCE = { hoch: 10, mittel: 15, niedrig: 20 };
function photoCutPercent(confidence) {
  const c = state.settings.photoCut;
  return c === 'auto' ? (CUT_BY_CONFIDENCE[confidence] ?? 15) : Number(c) || 0;
}

function showMealResult(out, kind, input, ctx = {}) {
  const isText = kind === 'text';
  const hint = ctx.hint || '';
  const questions = (out.questions || []).filter((q) => q.question && q.options?.length >= 2).slice(0, 3);
  const picked = questions.map(() => null);
  const cut = photoCutPercent(out.confidence);
  const f = 1 - cut / 100;
  const items = out.items.filter((it) => it.grams > 0 || it.kcal > 0).map((it) => ({
    ...it, amount: it.grams,
    kcal: it.kcal * f, carbs_g: it.carbs_g * f, protein_g: it.protein_g * f, fat_g: it.fat_g * f,
  }));
  const body = openSheet(`
    <div class="est-head">
      ${isText ? textThumb() : `<img class="photo-thumb" src="${input}" alt="">`}
      <div><h2>${isText ? esc(cap(input)) : 'Geschätzte Mahlzeit'}</h2><span class="conf ${esc(out.confidence)}">Sicherheit: ${esc(out.confidence)}</span></div>
    </div>
    <div class="big-kcal"><b id="pKcal">0</b><span>kcal</span></div>
    ${cut ? `<p class="per100">${cut} % von der Schätzung abgezogen</p>` : ''}
    <div class="mac-row">
      <div class="c"><b id="pC">0</b><small>Kohlenh.</small></div>
      <div class="p"><b id="pP">0</b><small>Eiweiß</small></div>
      <div class="f"><b id="pF">0</b><small>Fett</small></div>
    </div>
    ${questions.length ? `<div class="ask">
      <p class="ask-title">Kurze Rückfragen für eine genauere Schätzung</p>
      ${questions.map((q, i) => `<div class="ask-q"><b>${esc(q.question)}</b>
        <div class="ask-opts">${q.options.slice(0, 4).map((o, j) => `<button class="chip" data-q="${i}" data-o="${j}" aria-pressed="false">${esc(o)}</button>`).join('')}</div></div>`).join('')}
      <button class="btn primary wide" id="pRefine" disabled>Genauer schätzen</button>
      <p class="ask-skip">Oder einfach überspringen und unten hinzufügen.</p>
    </div>` : ''}
    ${ctx.answers?.length ? `<p class="note">Berücksichtigt: ${esc(ctx.answers.map((a) => a.answer).join(', '))}</p>` : ''}
    <div id="pItems"></div>
    ${out.notes ? `<p class="note">${esc(out.notes)}</p>` : ''}
    <label class="form" style="margin:12px 0"><span style="font-size:14px;font-weight:700;color:var(--muted)">Stimmt was nicht? Ergänze es:</span>
      <div class="row"><input id="pHint" placeholder="z. B. mit Sahnesoße, große Portion" value="${esc(hint)}"><button class="btn" id="pRedo">Neu</button></div></label>
    <div class="amount"><span></span><select id="pMeal" class="field" aria-label="Mahlzeit" style="min-width:150px">${mealOptions(addMeal())}</select></div>
    <div class="actions"><button class="btn primary wide" id="pAdd">Hinzufügen</button></div>`);

  const scaled = (it) => { const k = it.grams ? it.amount / it.grams : 1; return { kcal: it.kcal * k, carbs: it.carbs_g * k, protein: it.protein_g * k, fat: it.fat_g * k }; };
  const sum = () => {
    const t = items.reduce((a, it) => { const v = scaled(it); return { kcal: a.kcal + v.kcal, carbs: a.carbs + v.carbs, protein: a.protein + v.protein, fat: a.fat + v.fat }; }, { kcal: 0, carbs: 0, protein: 0, fat: 0 });
    $('#pKcal', body).textContent = fmt(t.kcal);
    $('#pC', body).textContent = fmt1(t.carbs) + ' g';
    $('#pP', body).textContent = fmt1(t.protein) + ' g';
    $('#pF', body).textContent = fmt1(t.fat) + ' g';
    $('#pAdd', body).disabled = !items.length;
  };
  const drawItems = () => {
    $('#pItems', body).innerHTML = items.length ? items.map((it, i) => `<div class="est-item">
        <div><b>${esc(it.name)}</b><small id="pk${i}">${fmt(scaled(it).kcal)} kcal</small></div>
        <div class="unit-wrap"><input type="number" inputmode="decimal" min="0" step="any" data-i="${i}" value="${round(it.amount)}" aria-label="Menge ${esc(it.name)} in Gramm"></div>
        <button class="x" data-del="${i}" aria-label="${esc(it.name)} entfernen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`).join('') : '<p class="empty">Kein Essen erkannt.</p>';
    sum();
  };
  $('#pItems', body).addEventListener('input', (e) => {
    const i = e.target.dataset.i; if (i == null) return;
    items[i].amount = num(e.target.value) || 0;
    $(`#pk${i}`, body).textContent = `${fmt(scaled(items[i]).kcal)} kcal`;
    sum();
  });
  $('#pItems', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    items.splice(+b.dataset.del, 1); drawItems();
  });
  drawItems();

  // Antworten antippen (pro Frage eine Antwort, nochmal tippen hebt sie auf)
  const answers = () => questions.map((q, i) => (picked[i] == null ? null : { question: q.question, answer: q.options[picked[i]] })).filter(Boolean);
  body.querySelector('.ask')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const qi = +b.dataset.q, oi = +b.dataset.o;
    picked[qi] = picked[qi] === oi ? null : oi;
    $$(`[data-q="${qi}"]`, body).forEach((c) => { const on = picked[qi] === +c.dataset.o; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
    $('#pRefine', body).disabled = !answers().length;
  });
  const redo = () => estimate(kind, input, {
    prev: ctx.prev || out,
    answers: [...(ctx.answers || []), ...answers()],
    hint: $('#pHint', body).value.trim(),
  });
  $('#pRefine', body)?.addEventListener('click', redo);
  $('#pRedo', body).onclick = redo;
  $('#pAdd', body).onclick = () => {
    const meal = $('#pMeal', body).value;
    if (isText) {
      // Text-Schätzung → ein Eintrag mit dem eingegebenen Namen (landet so auch in „Meine Lebensmittel“)
      const parts = items.filter((it) => it.amount > 0);
      const grams = parts.reduce((a, it) => a + it.amount, 0);
      if (!(grams > 0)) return;
      const t = parts.reduce((a, it) => { const v = scaled(it); return { kcal: a.kcal + v.kcal, carbs: a.carbs + v.carbs, protein: a.protein + v.protein, fat: a.fat + v.fat }; }, { kcal: 0, carbs: 0, protein: 0, fat: 0 });
      const name = cap(input);
      addEntry({ name, brand: '', unit: 'g', baseAmount: grams, serving: Math.round(grams), src: 'text', base: t }, Math.round(grams), meal, 'text');
      back(layers.length);
      toast(`${name} hinzugefügt`);
      return;
    }
    for (const it of items) {
      if (!(it.amount > 0)) continue;
      const g = it.grams || it.amount;
      addEntry({ name: it.name, brand: '', unit: 'g', baseAmount: g, src: 'foto',
        base: { kcal: it.kcal, carbs: it.carbs_g, protein: it.protein_g, fat: it.fat_g } }, it.amount, meal, 'foto');
    }
    back(layers.length);
    toast(`${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'} hinzugefügt`);
  };
}

// ---------------------------------------------------------------- Schätzen über den Claude-Chat (Abo statt API-Schlüssel)
// Die App kann den Chat nicht selbst fragen. Sie öffnet ihn mit fertiger Frage; Claude schreibt am Ende
// eine Zeile „KALORIEN-APP {…}“, die man kopiert und hier einfügt.
const HANDOFF_KEY = 'kalorien.handoff';
const HANDOFF_FORMAT = {
  meal: '{"name":"kurzer Name","gramm":0,"kcal":0,"kh":0,"eiweiss":0,"fett":0,"sicherheit":"hoch|mittel|niedrig"}',
  label: '{"name":"Produktname","marke":"","einheit":"g","kcal":0,"kh":0,"eiweiss":0,"fett":0,"portion":0}',
};
function handoffPrompt(kind, text) {
  const end = (what, fmt) => `\n\nSchreib ganz am Ende ${what} als einzelne Zeile in einem Codeblock, genau in diesem Format (Zahlen mit Punkt, ohne Einheiten):\nKALORIEN-APP ${fmt}`;
  if (kind === 'label') {
    return 'Ich schicke dir gleich ein Foto der Nährwerttabelle einer Verpackung. Lies die Nährwerte ab (Brennwert in kcal; steht nur kJ da, rechne kJ / 4,184). Stehen nur Werte pro Portion da, rechne auf 100 g bzw. 100 ml um. Erkenne, wenn möglich, Produktname und Marke.'
      + end('die Werte pro 100 g bzw. 100 ml ("einheit" ist "g" oder "ml", "portion" ist die Portionsgröße in g/ml oder 0)', HANDOFF_FORMAT.label);
  }
  const intro = kind === 'text'
    ? `Ich habe gegessen: ${text}\nSchätze die Kalorien und Nährwerte. Es gibt kein Foto, geh von einer üblichen Portion in Deutschland aus.`
    : 'Ich schicke dir gleich ein Foto von meinem Essen. Schätze die Kalorien und Nährwerte.';
  return intro + ' Zerlege es in die Bestandteile, rechne Öl, Butter, Soßen und Zucker realistisch ein und nenne kurz deine Annahmen. Wenn etwas Wichtiges unklar ist, das die Kalorien stark verändert (z. B. Portionsgröße, Zubereitung, Anzahl), frag mich zuerst kurz mit Antwortmöglichkeiten.'
    + end('die Summe für alles zusammen', HANDOFF_FORMAT.meal);
}
function parseHandoff(t) {
  t = String(t || '').replace(/[„“”″]/g, '"');
  const all = [...t.matchAll(/\{[^{}]*"kcal"[^{}]*\}/g)];
  if (!all.length) return null;
  try {
    const j = JSON.parse(all.at(-1)[0]);
    const n = (v) => Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0);
    const r = {
      name: String(j.name || '').trim(), brand: String(j.marke || '').trim(), unit: j.einheit === 'ml' ? 'ml' : 'g',
      grams: n(j.gramm), kcal: n(j.kcal), carbs: n(j.kh), protein: n(j.eiweiss ?? j['eiweiß']), fat: n(j.fett), portion: n(j.portion),
      conf: ['hoch', 'mittel', 'niedrig'].includes(j.sicherheit) ? j.sicherheit : 'mittel',
      isLabel: 'einheit' in j && !('gramm' in j),
    };
    return r.kcal > 0 ? r : null;
  } catch { return null; }
}
function clearHandoff() { try { localStorage.removeItem(HANDOFF_KEY); } catch { /* egal */ } }
function startHandoff(kind, text = '') {
  const h = { kind, text, meal: addScreen.hidden ? defaultMeal() : addMeal(), code: kind === 'label' ? pendingCode : '', ts: Date.now() };
  try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(h)); } catch { /* egal */ }
  showHandoff(h);
}
function resumeHandoff() {
  try {
    const h = JSON.parse(localStorage.getItem(HANDOFF_KEY) || 'null');
    if (h && Date.now() - h.ts < 3 * 3600e3) setTimeout(() => showHandoff(h, true), 300); else clearHandoff();
  } catch { clearHandoff(); }
}
function showHandoff(h, resumed = false) {
  const prompt = handoffPrompt(h.kind, h.text);
  const url = 'https://claude.ai/new?q=' + encodeURIComponent(prompt);
  const what = h.kind === 'text' ? cap(h.text) : h.kind === 'label' ? 'Nährwerttabelle' : 'Essen fotografieren';
  const step1 = h.kind === 'text' ? 'Die Frage steht im Chat schon drin, schick sie einfach ab.'
    : `Die Frage steht im Chat schon drin. Tippe dort auf das Kamera-Symbol, fotografiere ${h.kind === 'label' ? 'die Nährwerttabelle' : 'dein Essen'} und schick beides ab.`;
  const body = openSheet(`
    <div class="est-head">${textThumb()}<div><h2>${esc(what)}</h2><p class="sub" style="margin:0">Im Claude-Chat schätzen · über dein Abo</p></div></div>
    <ol class="steps">
      <li class="${resumed ? 'done' : ''}"><b>Claude fragen</b><span>${step1} Fehlt die Frage, ist sie kopiert: einfach einfügen.</span>
        <a class="btn ${resumed ? '' : 'primary '}wide" id="hoOpen" href="${esc(url)}" target="_blank" rel="noopener">Claude-Chat öffnen</a></li>
      <li><b>Antwort kopieren</b><span>Am Ende schreibt Claude eine Zeile, die mit <code>KALORIEN-APP</code> beginnt. Tippe beim Codeblock auf „Kopieren“.</span></li>
      <li><b>Hier einfügen</b>
        <button class="btn ${resumed ? 'primary ' : ''}wide" id="hoPaste">Antwort einfügen</button>
        <textarea id="hoText" class="field" rows="2" placeholder="… oder hier lange drücken und „Einsetzen“ wählen"></textarea>
        <p class="err" id="hoErr" hidden></p></li>
    </ol>
    <button class="link-btn" id="hoCancel">Abbrechen</button>`);
  $('#hoOpen', body).addEventListener('click', () => { navigator.clipboard?.writeText(prompt).catch(() => {}); });
  bindPaste(body, h);
  $('#hoCancel', body).onclick = () => { clearHandoff(); back(); };
}
// Einfügen-Knopf + Feld (#hoPaste, #hoText, #hoErr) in einem Sheet verdrahten
function bindPaste(body, h) {
  const err = (msg) => { const e = $('#hoErr', body); e.textContent = msg; e.hidden = !msg; };
  const take = (txt) => {
    const r = parseHandoff(txt);
    if (!r) { err('Darin ist keine KALORIEN-APP-Zeile. Kopiere die Zeile ganz am Ende von Claudes Antwort.'); return; }
    finishHandoff(h, r);
  };
  $('#hoPaste', body).onclick = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t) throw new Error('leer');
      take(t);
    } catch {
      $('#hoText', body).focus();
      err('Einfügen ging nicht automatisch: Halte den Finger ins Feld darüber und wähle „Einsetzen“.');
    }
  };
  $('#hoText', body).addEventListener('input', (e) => { if (/kcal/.test(e.target.value)) take(e.target.value); });
}

// Direkt im Claude-Chat angefangen (z. B. Foto dort hochgeladen) → nur noch Claudes Zeile einfügen
const CLAUDE_INSTRUCTIONS = `Du hilfst mir beim Kalorienzählen für meine Kalorien-App.
Wenn ich dir ein Foto von Essen schicke oder beschreibe, was ich gegessen habe, schätze Kalorien und Nährwerte: Zerlege es in die Bestandteile, rechne Öl, Butter, Soßen und Zucker realistisch ein und nenne kurz deine Annahmen. Wenn etwas Wichtiges unklar ist, das die Kalorien stark verändert (Portionsgröße, Zubereitung, Anzahl), frag mich zuerst kurz mit Antwortmöglichkeiten.
Schreib am Ende jeder Schätzung die Summe als einzelne Zeile in einem Codeblock, genau in diesem Format (Zahlen mit Punkt, ohne Einheiten):
KALORIEN-APP ${HANDOFF_FORMAT.meal}
Wenn ich dir eine Nährwerttabelle schicke, lies die Werte pro 100 g bzw. 100 ml ab (nur kJ angegeben: kJ / 4,184) und schreib stattdessen:
KALORIEN-APP ${HANDOFF_FORMAT.label}
Wenn ich sage, du sollst etwas in die Kalorien-App eintragen oder hinzufügen, schreib einfach die passende KALORIEN-APP-Zeile noch einmal. Eintragen tue ich sie selbst, indem ich sie kopiere.`;
function showPaste() {
  const h = { kind: 'paste', text: '', meal: defaultMeal(), code: '', ts: Date.now() };
  const body = openSheet(`
    <div class="est-head">${textThumb()}<div><h2>Aus dem Claude-Chat</h2><p class="sub" style="margin:0">Claudes Schätzung in die App übernehmen</p></div></div>
    <p class="sub" style="margin-top:12px">Kopiere im Chat die Zeile, die mit <code>KALORIEN-APP</code> beginnt (beim Codeblock auf „Kopieren“ tippen), und füge sie hier ein.</p>
    <button class="btn primary wide" id="hoPaste">Antwort einfügen</button>
    <textarea id="hoText" class="field paste-field" rows="2" placeholder="… oder hier lange drücken und „Einsetzen“ wählen"></textarea>
    <p class="err" id="hoErr" hidden></p>
    <details class="howto"><summary>So richtest du Claude einmal ein</summary>
      <ol class="steps">
        <li><b>Projekt anlegen</b><span>In Claude unter „Projekte“ ein neues Projekt „Kalorien“ erstellen.</span></li>
        <li><b>Anweisung einfügen</b><span>Diese Anweisung kopieren und in die Projekt-Anweisungen einfügen. Dann schreibt Claude die Zeile jedes Mal von selbst.</span>
          <button class="btn wide" id="copyInstr">Anweisung kopieren</button></li>
        <li><b>Loslegen</b><span>Im Projekt einen Chat starten, Foto hochladen oder Essen beschreiben, die Zeile kopieren und hier einfügen.</span></li>
      </ol>
    </details>`);
  bindPaste(body, h);
  $('#copyInstr', body).onclick = async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(CLAUDE_INSTRUCTIONS); b.textContent = 'Kopiert ✓'; }
    catch { b.textContent = 'Kopieren ging nicht'; }
  };
}
$('#pasteClaude').addEventListener('click', showPaste);
function finishHandoff(h, r) {
  clearHandoff();
  if (h.kind === 'label' || (h.kind === 'paste' && r.isLabel)) {
    if (h.code) pendingCode = h.code;
    showLabelResult({ found: true, product_name: r.name, brand: r.brand, unit: r.unit, kcal_per_100: r.kcal, carbs_per_100: r.carbs,
      protein_per_100: r.protein, fat_per_100: r.fat, serving_size: r.portion, notes: '' }, '');
    return;
  }
  const cut = photoCutPercent(r.conf), f = 1 - cut / 100;
  const grams = Math.round(r.grams);
  const base = { kcal: r.kcal * f, carbs: r.carbs * f, protein: r.protein * f, fat: r.fat * f };
  const src = h.kind === 'meal' ? 'foto' : 'text';
  const name = h.kind === 'text' ? cap(h.text) : (r.name || 'Mahlzeit');
  const food = grams > 0
    ? { name, brand: '', unit: 'g', baseAmount: grams, serving: grams, src, base }
    : { name, brand: '', unit: 'Portion', baseAmount: 1, src, base };
  showFood(food, { meal: h.meal, note: `Im Claude-Chat geschätzt (Sicherheit: ${r.conf})${cut ? `, ${cut} % abgezogen` : ''}.` });
}

// ---------------------------------------------------------------- Einstellungen
function openSettings() {
  const s = state.settings;
  const p = s.profile || { sex: 'm', age: 30, height: 180, weight: 80, activity: 1.375, target: -500 };
  const body = openSheet(`<div class="settings">
    <div class="settings-head"><h2>Einstellungen</h2>${sprite(AXOLOTL, 'set-pet', 0.7)}</div>
    <h3>Design</h3>
    <div class="themes">${THEMES.map((t) => `<button class="theme-sw${t.id === s.theme ? ' on' : ''}" data-pick-theme="${t.id}" aria-pressed="${t.id === s.theme}">
      <i style="background:linear-gradient(160deg,${t.a},${t.b})"></i>${t.name}</button>`).join('')}</div>
    <h3>Tägliches Kalorienziel</h3>
    <input id="sGoal" class="goal-big" type="number" inputmode="numeric" min="800" max="6000" step="10" value="${s.goal}">
    <details style="margin-top:10px"><summary style="font-weight:800;color:var(--brand);min-height:44px;display:flex;align-items:center;cursor:pointer">Ziel berechnen lassen</summary>
      <div class="form" style="margin-top:6px">
        <div class="grid2">
          <label>Geschlecht<select id="pSex" class="field"><option value="m" ${p.sex === 'm' ? 'selected' : ''}>männlich</option><option value="w" ${p.sex === 'w' ? 'selected' : ''}>weiblich</option></select></label>
          <label>Alter<input id="pAge" type="number" inputmode="numeric" value="${p.age}"></label>
          <label>Größe (cm)<input id="pHeight" type="number" inputmode="numeric" value="${p.height}"></label>
          <label>Gewicht (kg)<input id="pWeight" type="number" inputmode="decimal" step="any" value="${p.weight}"></label>
        </div>
        <label>Aktivität<select id="pAct" class="field">
          ${[[1.2, 'Kaum Bewegung (Büro)'], [1.375, 'Leicht aktiv (1–3× Sport/Woche)'], [1.55, 'Aktiv (3–5× Sport/Woche)'], [1.725, 'Sehr aktiv (6–7× Sport/Woche)']].map(([v, l]) => `<option value="${v}" ${p.activity == v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label>Ziel<select id="pTarget" class="field">
          ${[[-500, 'Abnehmen (≈ 0,5 kg/Woche)'], [-250, 'Langsam abnehmen'], [0, 'Gewicht halten'], [250, 'Langsam zunehmen'], [500, 'Zunehmen']].map(([v, l]) => `<option value="${v}" ${p.target == v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <button class="btn wide" id="pCalc">Berechnen</button>
        <p class="help" id="pOut">Formel nach Mifflin-St Jeor × Aktivitätsfaktor.</p>
      </div>
    </details>

    <h3>Makro-Verteilung (%)</h3>
    <div class="split">
      <label class="form"><span style="font-size:13px;font-weight:700;color:var(--carbs)">Kohlenh.</span><input id="sC" type="number" inputmode="numeric" value="${s.split.c}"></label>
      <label class="form"><span style="font-size:13px;font-weight:700;color:var(--protein)">Eiweiß</span><input id="sP" type="number" inputmode="numeric" value="${s.split.p}"></label>
      <label class="form"><span style="font-size:13px;font-weight:700;color:var(--fat)">Fett</span><input id="sF" type="number" inputmode="numeric" value="${s.split.f}"></label>
    </div>
    <p class="help" id="splitHelp"></p>

    <h3>Schätzen mit Claude</h3>
    <label class="form"><span style="font-size:14px;font-weight:700;color:var(--muted)">Wie soll Claude schätzen?</span>
      <select id="sVia" class="field">
        <option value="chat" ${s.via !== 'api' ? 'selected' : ''}>Über den Claude-Chat (dein Abo)</option>
        <option value="api" ${s.via === 'api' ? 'selected' : ''}>Direkt in der App (API-Schlüssel)</option>
      </select></label>
    <p class="help" id="viaHelp"></p>
    <div id="apiBox">
    <label class="form"><span style="font-size:14px;font-weight:700;color:var(--muted)">API-Schlüssel</span>
      <input id="sKey" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(s.apiKey)}"></label>
    <label class="form" style="margin-top:10px"><span style="font-size:14px;font-weight:700;color:var(--muted)">Modell</span>
      <select id="sModel" class="field">${MODELS.map((m) => `<option value="${m.id}" ${m.id === s.model ? 'selected' : ''}>${m.name}</option>`).join('')}</select></label>
    <p class="help" id="modelHelp"></p>
    <p class="help">Der Schlüssel bleibt nur auf diesem Gerät. Fotos gehen direkt an die Claude API und werden sonst nirgends gespeichert.</p>
    </div>
    <label class="form" style="margin-top:10px"><span style="font-size:14px;font-weight:700;color:var(--muted)">Abzug bei Schätzungen von Claude</span>
      <select id="sCut" class="field">
        ${[['auto', 'Nach Sicherheit (10–20 %)'], ['0', 'Kein Abzug'], ['10', '10 %'], ['15', '15 %'], ['20', '20 %']].map(([v, l]) => `<option value="${v}" ${String(s.photoCut) === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></label>
    <p class="help">Gilt für fotografiertes und beschriebenes Essen, nicht für gescannte Produkte oder abgelesene Nährwerttabellen. „Nach Sicherheit“: hohe Sicherheit −10 %, mittlere −15 %, niedrige −20 %.</p>

    <h3>Daten</h3>
    <div class="actions">
      <button class="btn wide" id="sExport">Backup exportieren</button>
      <label class="btn wide" style="display:grid;place-items:center;cursor:pointer"><input type="file" accept="application/json,.json" id="sImport" hidden>Backup importieren</label>
      <button class="btn wide danger" id="sReset">Alle Daten löschen</button>
    </div>
    <h3>App</h3>
    <div class="actions"><button class="btn wide" id="sUpdate">Nach Update suchen</button></div>
    <p class="help">Version ${APP_VERSION} · Deine Einträge bleiben beim Aktualisieren erhalten.</p>
    <div class="actions" style="margin-top:20px"><button class="btn primary wide" id="sSave">Speichern</button></div>
  </div>`);

  $$('[data-pick-theme]', body).forEach((b) => b.addEventListener('click', () => {
    state.settings.theme = b.dataset.pickTheme;
    applyTheme(); save();
    $$('[data-pick-theme]', body).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  }));
  const splitCheck = () => {
    const t = (num($('#sC').value) || 0) + (num($('#sP').value) || 0) + (num($('#sF').value) || 0);
    $('#splitHelp').textContent = t === 100 ? 'Summe: 100 % ✓' : `Summe: ${t} % – sollte 100 % ergeben.`;
    return t === 100;
  };
  ['#sC', '#sP', '#sF'].forEach((id) => $(id, body).addEventListener('input', splitCheck));
  splitCheck();
  const modelHelp = () => { $('#modelHelp').textContent = 'Kosten grob: ' + MODELS.find((m) => m.id === $('#sModel').value).cost + ' (Foto oder Text).'; };
  $('#sModel').addEventListener('change', modelHelp); modelHelp();
  const viaHelp = () => {
    const chat = $('#sVia').value === 'chat';
    $('#apiBox').hidden = chat;
    $('#viaHelp').textContent = chat
      ? 'Kein Schlüssel, keine Extrakosten: Die App öffnet den Claude-Chat mit fertiger Frage, und du kopierst Claudes Antwort zurück in die App.'
      : 'Claude antwortet direkt in der App, ohne Umweg über den Chat. Kostet pro Schätzung extra (siehe unten).';
  };
  $('#sVia').addEventListener('change', viaHelp); viaHelp();

  $('#pCalc').onclick = () => {
    const prof = { sex: $('#pSex').value, age: num($('#pAge').value), height: num($('#pHeight').value), weight: num($('#pWeight').value), activity: num($('#pAct').value), target: num($('#pTarget').value) };
    if (!prof.age || !prof.height || !prof.weight) { $('#pOut').textContent = 'Bitte Alter, Größe und Gewicht ausfüllen.'; return; }
    const bmr = 10 * prof.weight + 6.25 * prof.height - 5 * prof.age + (prof.sex === 'm' ? 5 : -161);
    const tdee = bmr * prof.activity;
    const goal = Math.max(prof.sex === 'm' ? 1500 : 1200, Math.round((tdee + prof.target) / 10) * 10);
    $('#sGoal').value = goal;
    $('#pOut').textContent = `Grundumsatz ≈ ${fmt(bmr)} kcal, Gesamtumsatz ≈ ${fmt(tdee)} kcal → Ziel ${fmt(goal)} kcal. Mit „Speichern“ übernehmen.`;
    state.settings.profile = prof;
  };

  $('#sExport').onclick = () => {
    const blob = new Blob([JSON.stringify(state, (k, v) => (k === 'apiKey' ? undefined : v), 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `kalorien-backup-${today()}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#sImport').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.days) throw new Error();
      const key = state.settings.apiKey;
      state = { ...structuredClone(DEFAULTS), ...data, settings: { ...DEFAULTS.settings, ...data.settings, apiKey: key } };
      if (!('via' in (data.settings || {}))) state.settings.via = key ? 'api' : 'chat';
      save(); render(); back(); toast('Backup importiert');
    } catch { toast('Datei ist kein gültiges Backup'); }
  };
  $('#sUpdate').onclick = (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Lade neu …'; checkForUpdate(); };
  $('#sReset').onclick = (e) => {
    const b = e.currentTarget;
    if (b.dataset.sure) {
      const key = state.settings.apiKey;
      state = structuredClone(DEFAULTS); state.settings.apiKey = key;
      save(); render(); back(); toast('Alle Daten gelöscht');
    } else { b.dataset.sure = '1'; b.textContent = 'Wirklich alles löschen? Nochmal tippen'; }
  };
  $('#sSave').onclick = () => {
    const goal = num($('#sGoal').value);
    if (!goal || goal < 500) { $('#sGoal').focus(); return; }
    if (!splitCheck()) { $('#sC').focus(); return; }
    Object.assign(state.settings, {
      goal: Math.round(goal),
      split: { c: num($('#sC').value), p: num($('#sP').value), f: num($('#sF').value) },
      via: $('#sVia').value, apiKey: $('#sKey').value.trim(), model: $('#sModel').value, photoCut: $('#sCut').value,
    });
    save(); render(); back(); toast('Einstellungen gespeichert');
  };
}

// ---------------------------------------------------------------- Ereignisse Tagebuch
$('#prevDay').addEventListener('click', () => { current = addDays(current, -1); render(); });
$('#nextDay').addEventListener('click', () => { current = addDays(current, 1); render(); });
$('#dateLabel').addEventListener('click', () => { current = today(); render(); });
$('#openSettings').addEventListener('click', openSettings);
$('#fab').addEventListener('click', () => openAdd(null));
$('#meals').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) return openAdd(add.dataset.add);
  const en = e.target.closest('[data-entry]');
  if (en) editEntry(en.dataset.entry);
});
// Um Mitternacht oder nach längerer Pause wieder auf „Heute“ springen
let lastSeenDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== lastSeenDay) {
    if (current === lastSeenDay) current = today();
    lastSeenDay = today();
    render();
  }
});

function applyTheme() {
  const t = THEMES.find((x) => x.id === state.settings.theme) || THEMES[0];
  document.documentElement.dataset.theme = t.id;
  $('meta[name="theme-color"]').content = t.b;
}
applyTheme();
// Pixel-Tiere (nur Deko, bewegen sich auf der Stelle)
$('#heroPet').innerHTML = sprite(DUCK);
$('#weekPet').innerHTML = sprite(BEAR, '', 0.6);

render();
resumeHandoff();
if (!state.settings.apiKey && !localStorage.getItem('kalorien.welcomed')) {
  try { localStorage.setItem('kalorien.welcomed', '1'); } catch { /* egal */ }
  setTimeout(() => toast('Tipp: Kalorienziel oben rechts einstellen'), 800);
}

// Offline-Fähigkeit & Updates
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // iOS lädt Apps vom Home-Bildschirm beim Zurückkehren oft nicht neu → dann selbst nach Updates schauen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // Neue Version ist aktiv → neu laden, aber nicht mitten in einer Eingabe
  let hadController = !!navigator.serviceWorker.controller;
  let reloadPending = false;
  const reloadNow = () => { try { sessionStorage.setItem('kalorien.updated', '1'); } catch { /* egal */ } location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; } // allererste Installation: nichts zu tun
    if (!layers.length && document.visibilityState === 'visible') reloadNow(); else reloadPending = true;
  });
  document.addEventListener('visibilitychange', () => { if (reloadPending && document.visibilityState === 'hidden') reloadNow(); });
  if (sessionStorage.getItem('kalorien.updated')) {
    sessionStorage.removeItem('kalorien.updated');
    setTimeout(() => toast(`App aktualisiert (Version ${APP_VERSION})`), 600);
  }
}
async function checkForUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  await reg?.update().catch(() => {});
  // gespeicherte App-Dateien verwerfen (deine Einträge bleiben erhalten) und frisch laden
  if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  try { sessionStorage.setItem('kalorien.updated', '1'); } catch { /* egal */ }
  location.reload();
}
