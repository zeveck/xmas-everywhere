// padplay.js: the whole game on a controller, on the same buttons as its sister game, Tip Tap Toys. At work ✕ and the
// four shoulder buttons all tap (one press, one tap, as with keys and fingers), so the hands can take turns, while the
// stick or d-pad moves a bright highlight through the jobs, the shop and the Declare button, and □ presses what it's on:
// tapping and shopping never wait for each other. Everywhere else the highlight moves between the buttons and ✕ presses one.
import { pad, padOn, lastInput, usedInput, onInputChange, button, paintButtons } from './gamepad.js';
export { pad, lastInput, padOn };

const CONFIRM = 0, BACK = 1, BUY = 2, CATCH = 3, CREATE = 8, OPTIONS = 9;
const TAP = [CONFIRM, 4, 5, 6, 7];      // ✕, L1, R1, L2, R2
const PAUSE_FIRST = 600;                // ms without tapping before ✕ can press a card's button
const $ = (id) => document.getElementById(id);
const shown = (e) => !!(e && e.isConnected && e.getClientRects().length);
let game = null;                        // main.js's side of it
export function setup(hooks) { game = hooks; }

// ---------- where the player is ----------
// what: the very card or menu page open, so a new one counts as a new place
function scopeNow() {
  if (!$('pauseLayer').hidden) { const h = $('pauseBox').querySelector('h2'); return { name: 'pause', what: h, page: h?.textContent, root: $('pauseBox') }; }
  const card = game.card();
  if (card) return { name: 'card', what: card, page: card.type, root: $('cardLayer') };
  const id = game.screen();
  return { name: id, what: id, page: id === 'game' ? game.tab() : '', root: $(id) };
}

// ---------- the highlight ----------
const STOPS = { title: '.title-buttons button, .title-links a, #titleMute', game: '.item, #btnDeclare', pause: 'button, label' };
const PANEL = '#panel .item';           // the shop, and on phones the jobs
const FIRST = {
  game: ['#panel .item.sel:not(.owned)', '#panel .item.glowing', '#panel .item:not(.cant):not(.locked):not(.owned)', '#panel .item:not(.locked):not(.owned)', '#panel .item'],
  card: ['.mitten', 'button.big'], actcard: ['#actBegin'],
};
const ASK_FIRST = ['confirm', 'declare-confirm', 'replace']; // these start on their way out
let cur = null;
const memory = new Map();               // what was highlighted in each place
const place = (s) => `${s.name}:${s.page}`;
const keyOf = (e) => e.dataset.buy || e.id || e.textContent;
const stops = (s) => (s.root ? [...s.root.querySelectorAll(STOPS[s.name] || 'button')].filter((e) => shown(e) && !e.disabled) : []);
function unlight() { cur?.removeAttribute('data-pad'); cur?.querySelector(':scope > .pad-do')?.remove(); cur = null; }
function light(s, e, scroll = true) {
  if (cur !== e) {
    unlight(); cur = e;
    memory.set(place(s), keyOf(e));
  }
  if (!e.hasAttribute('data-pad')) e.setAttribute('data-pad', '');
  if ((s.name === 'game' || s.name === 'card') && !e.querySelector(':scope > .pad-do')) e.append(button(s.name === 'game' ? 'left' : 'bottom', 'pad-do'));
  if (scroll) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// the highlighted button here, choosing one if there's none yet
function focused(s) {
  if (cur && shown(cur) && !cur.disabled && s.root?.contains(cur)) return cur;
  unlight();
  const all = stops(s);
  if (!all.length) return null;
  const had = memory.get(place(s));
  let e = had && all.find((x) => keyOf(x) === had);
  if (s.name === 'card' && ASK_FIRST.includes(s.page)) e ||= all[all.length - 1];
  for (const q of FIRST[s.name] || []) e ||= all.find((x) => x.matches(q));
  e ||= all[0];
  light(s, e, s.name === 'game');
  return e;
}
// the nearest thing that way: straight ahead first, then off to the side
function nextTo(s, from, dir) {
  const a = from.getBoundingClientRect(), h = dir === 'left' || dir === 'right', sg = dir === 'right' || dir === 'down' ? 1 : -1;
  const lo = (r) => (h ? r.left : r.top), hi = (r) => (h ? r.right : r.bottom);
  const clo = (r) => (h ? r.top : r.left), chi = (r) => (h ? r.bottom : r.right);
  let best = null, bs = Infinity;
  for (const e of stops(s)) {
    if (e === from || e.id === 'btnDeclare') continue;
    const r = e.getBoundingClientRect();
    if ((lo(r) + hi(r) - lo(a) - hi(a)) * sg <= 8) continue;
    const edge = sg > 0 ? lo(r) - hi(a) : lo(a) - hi(r);
    if (edge < -0.6 * Math.min(hi(a) - lo(a), hi(r) - lo(r))) continue; // beside it, not past it
    // At work, up and down stay in the column; left and right cross the stage to whatever's level.
    if (!h && s.name === 'game' && !!e.closest('#shelf') !== !!from.closest('#shelf')) continue;
    const gap = Math.max(0, clo(r) - chi(a), clo(a) - chi(r));
    const score = Math.max(0, edge) + gap * 2.5 + Math.abs((clo(r) + chi(r)) / 2 - (clo(a) + chi(a)) / 2) * 0.15;
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}
const scroller = (s) => [s.root, ...(s.root?.querySelectorAll('*') || [])].find((e) => e && e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
function move(s, dir, again) {
  const had = cur && shown(cur) && s.root?.contains(cur);
  const f = focused(s);
  if (!had && f) return; // it just appeared: that was the move
  if (s.name === 'game' && f) return moveAtWork(s, f, dir, again);
  const range = f?.querySelector('input[type=range]');
  if (range && (dir === 'left' || dir === 'right')) {
    if (dir === 'left') range.stepDown(); else range.stepUp();
    range.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const n = f && nextTo(s, f, dir), sc = dir === 'up' || dir === 'down' ? scroller(s) : null;
  if (sc) { // reading comes first: a button still out of sight is scrolled to, not jumped to
    const r = n?.getBoundingClientRect(), v = sc.getBoundingClientRect();
    if (!n || (dir === 'down' ? r.top > v.bottom : r.bottom < v.top)) { sc.scrollBy({ top: dir === 'up' ? -120 : 120 }); return; }
  }
  if (n) light(s, n);
}
function moveAtWork(s, f, dir, again) {
  const panel = !!f.closest('#panel');
  if (f.id === 'btnDeclare') { // down goes back to the shop
    if (dir !== 'down') return;
    memory.delete(place(s)); unlight(); focused(s);
    return;
  }
  const n = nextTo(s, f, dir);
  if (n) return light(s, n);
  if (dir === 'up' && panel && shown($('btnDeclare'))) return light(s, $('btnDeclare'), false);
  // Past the shop's edge is the next tab (a fresh push each: a held stick doesn't fly through them).
  if (panel && !again && (dir === 'right' || dir === 'left')) tabOver(dir === 'right' ? 1 : -1);
}
function tabOver(by) {
  const tabs = [...document.querySelectorAll('.tab')].filter(shown);
  if (!tabs.length) return;
  tabs[(tabs.findIndex((b) => b.classList.contains('on')) + by + tabs.length) % tabs.length].click();
  const s = scopeNow();
  if (focused(s)?.closest('#panel')) return;
  memory.delete(place(s)); unlight(); focused(s); // into the tab just opened
}

// ---------- what the buttons do ----------
let lastTap = -1e9;
function press(i, t, wasOn) {
  const s = scopeNow();
  const since = t - lastTap;
  if (TAP.includes(i)) lastTap = t;
  if (i === CREATE) return game.mute();
  if (s.name === 'game') {
    if (TAP.includes(i)) game.tap();
    else if (i === BUY && wasOn) focused(s)?.click();
    else if (i === CATCH && game.lucky()) game.catchLucky();
    else if (i === OPTIONS) game.pause(true);
    return;
  }
  // Tapping never presses a card's button (as with Space and Enter): ✕ only after a moment's pause.
  if (s.name === 'card') {
    if (i === BACK || i === OPTIONS) game.cardBack(); else if (i === CONFIRM && wasOn && since > PAUSE_FIRST) focused(s)?.click();
    return;
  }
  if (i === CONFIRM) { if (wasOn) { const f = focused(s); (f?.querySelector('input[type=checkbox]') || f)?.click(); } return; }
  if (s.name === 'pause') { if (i === BACK) s.root.querySelector('button.big')?.click(); else if (i === OPTIONS) game.pause(false); return; }
  if (i === BACK) $({ load: 'loadBack', howto: 'howtoBack', endings: 'endingsTitle' }[s.name])?.click();
}

// ---------- once a frame ----------
let lastWhat = null, lastPage = '', rightPushed = false, dressAt = 0, createDown = false;
function dress() {
  paintButtons();
  document.querySelectorAll('.pad-std').forEach((e) => (e.hidden = pad.standard));
}
// returns whether this is a new place
function arrived(s) {
  if (s.what === lastWhat && s.page === lastPage) return false;
  if (s.what !== lastWhat || s.name !== 'game') {
    // A stick held for the last screen moves nothing on this one until it's let go.
    pad.waitLetGo = rightPushed = true;
    unlight();
    // Cards start fresh, and so does the pause menu, unless it's back from one of its pages.
    if (s.name === 'card' || (s.name === 'pause' && !lastWhat?.tagName)) memory.delete(place(s));
  }
  // another act, or another game: the shop starts fresh
  if (s.name === 'actcard' || s.name === 'title') for (const k of [...memory.keys()]) if (k.startsWith('game:')) memory.delete(k);
  lastWhat = s.what; lastPage = s.page;
  return true;
}
export function tick(t) {
  const r = pad.poll(t);
  if (pad.seen) $('padAny').hidden = true;
  if (pad.connected && !$('padLost').hidden) $('padLost').hidden = true;
  if (r.lost && padOn()) { game.pause(true); $('padLost').hidden = false; dress(); }
  if (!pad.connected) { createDown = false; unlight(); luckySign(); return; }
  const wasOn = padOn();
  if (r.used) { usedInput('gamepad'); game.unlock(); }
  if (!padOn()) { createDown = false; return; }
  // Create acts as it's let go: held for a second, it reports a bug instead (vendor/report.js)
  if (r.pressed.includes(CREATE)) { r.pressed = r.pressed.filter((i) => i !== CREATE); createDown = true; }
  if (!wasOn || t > dressAt) { dressAt = t + 150; dress(); }
  if (window.gameReport?.isOpen()) { createDown = false; if (r.pressed.includes(BACK)) window.gameReport.close(); luckySign(); return; }
  if (createDown && !pad.held[CREATE]) { createDown = false; r.pressed.push(CREATE); }
  arrived(scopeNow());
  if (pad.waitLetGo) r.dir = null;
  for (const i of r.pressed) press(i, t, wasOn);
  const s = scopeNow();
  if (arrived(s) && pad.waitLetGo) r.dir = null;
  if (r.dir) move(s, r.dir, r.again);
  // the right stick: across, the next tab; up and down, scrolling
  if (!pad.rx) rightPushed = false;
  else if (!rightPushed && s.name === 'game' && Math.abs(pad.rx) > 0.6 && Math.abs(pad.rx) > Math.abs(pad.ry)) { rightPushed = true; tabOver(pad.rx > 0 ? 1 : -1); }
  const now = scopeNow();
  if (now.root) focused(now);
  if (pad.ry && now.name !== 'game') { const sc = scroller(now); if (sc) sc.scrollTop += pad.ry * 12; }
  luckySign();
}
// "△ Catch it!", following a shooting star (or a letter, a cloud, a comet)
function luckySign() {
  const p = padOn() && pad.connected ? game.lucky() : null, e = $('padLucky');
  if (e.hidden === !!p) e.hidden = !p;
  if (p) { e.style.left = p.x.toFixed(2) + '%'; e.style.top = p.y.toFixed(2) + '%'; }
}
onInputChange((on) => { if (!on) { unlight(); luckySign(); $('padLost').hidden = true; } });
