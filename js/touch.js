// Change scenes by touch, right on the display (kitchen tablet, Echo Show, or a mouse).
//   Swipe left / right   next / previous scene
//   Tap                  show the buttons: ◀ ▶, All scenes, Surprise (holidays)
// Changes go to the wall's state like the phone controller's, so every linked screen follows.
import { THEMES } from './modes-holiday.js?v=53';
import { TEAMS } from './data.js?v=53';
import { FUN } from './modes-fun.js?v=53';
import { render, Frame, W, H } from './renderer.js?v=53';

const mode = (key, label) => ({ label, patch: () => ({ mode: key }), on: s => s.mode === key });
const map = (view, label) => ({ label, patch: s => ({ mode: 'map', map: { ...(s.map || {}), view } }), on: s => s.mode === 'map' && (s.map?.view || 'weather') === view });
const GROUPS = [
  ['Everyday', [mode('clock', 'Clock'), mode('weather', 'Weather'), map('weather', 'Weather map'), mode('calendar', 'Calendar'), mode('countdown', 'Countdown'), mode('message', 'Message'), mode('rotate', 'Rotate')]],
  ['Family and fun', [...FUN.map(([view, label]) => ({ label, patch: s => ({ mode: 'fun', fun: { ...(s.fun || {}), view } }), on: s => s.mode === 'fun' && (s.fun?.view || 'life') === view })), map('quiz', 'State quiz'), map('visited', 'Been there')]],
  ['Holidays and seasons', THEMES.filter(([k]) => k !== 'gameday').map(([theme, label]) => ({ label: label.replace(/ \(.*/, ''), holiday: true,
    patch: s => ({ mode: 'holiday', holiday: { ...(s.holiday || {}), theme } }),
    on: s => (s.mode === 'holiday' ? s.holiday?.theme || 'auto' : s.mode) === theme }))],
  ['Scores', [...TEAMS.map(t => ({ label: t.label, thumb: t.label, patch: () => ({ mode: 'scoreboard', scoreboard: { team: t.key, label: t.abbr } }), on: s => s.mode === 'scoreboard' && (s.scoreboard?.team || TEAMS[0].key) === t.key })), mode('cfp', 'College Football Playoff')]],
];
const SCENES = GROUPS.flatMap(g => g[1]);
const HIDE_MS = 6000;

export function startTouch({ getState, setState, data, showNow }) {
  const st = () => getState() || {};
  const at = () => SCENES.findIndex(x => x.on(st()));
  const bar = document.getElementById('bar'), picker = document.getElementById('picker');
  let hideT = 0, shot = 0, openedAt = 0;

  function paint() {
    const x = SCENES[at()];
    bar.querySelector('[data-all] b').textContent = x?.label || 'Pick a scene';
    bar.querySelector('[data-kick]').hidden = !x?.holiday;
    picker.querySelectorAll('[data-i]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === at()));
  }
  function show() {
    paint(); bar.classList.add('on'); document.body.classList.add('touching');
    clearTimeout(hideT); hideT = setTimeout(hide, HIDE_MS);
  }
  function hide() { clearTimeout(hideT); bar.classList.remove('on'); document.body.classList.remove('touching'); }
  const go = i => { setState(SCENES[i].patch(st())); show(); };
  const step = d => { const i = at(); go(i < 0 ? 0 : (i + d + SCENES.length) % SCENES.length); };

  function openPicker() {
    hide();
    picker.innerHTML = `<header><h1>Scenes</h1><button data-close>Close</button></header>${GROUPS.map(([name, list]) => `<h2>${name}</h2><div class="grid">${list.map(x => `<button data-i="${SCENES.indexOf(x)}"><canvas width="${W}" height="${H}"></canvas><span></span></button>`).join('')}</div>`).join('')}`;
    const btns = [...picker.querySelectorAll('[data-i]')];
    btns.forEach(b => { b.lastElementChild.textContent = SCENES[b.dataset.i].label; });
    paint();
    openedAt = performance.now();
    picker.hidden = false; document.body.classList.add('touching');
    picker.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
    // Previews are the real scenes, one frame each, drawn a few at a time so the list opens right away.
    const mine = ++shot, f = new Frame();
    (function next() {
      if (mine !== shot) return;
      for (const b of btns.splice(0, 3)) {
        const x = SCENES[b.dataset.i], s = st();
        const ctx = b.firstElementChild.getContext('2d'), im = ctx.createImageData(W, H);
        try { render(x.thumb ? { mode: 'message', message: { text: x.thumb, color: '#ffd36b' } } : { ...s, ...x.patch(s) }, data, 4200, new Date(), f); } catch { f.clear(); }
        for (let i = 0; i < W * H; i++) { im.data.set(f.buf.subarray(i * 3, i * 3 + 3), i * 4); im.data[i * 4 + 3] = 255; }
        ctx.putImageData(im, 0, 0);
      }
      if (btns.length) requestAnimationFrame(next);
    })();
  }
  function closePicker() { shot++; picker.hidden = true; picker.innerHTML = ''; document.body.classList.remove('touching'); }

  // Fingers act on lift, not click: Chrome drops the click from a tap right after a swipe. Clicks are for the keyboard.
  let pressed = null;
  bar.onpointerdown = e => { pressed = e.target.closest('button'); };
  bar.onpointerup = e => { const b = e.target.closest('button'); if (b && b === pressed) press(b); pressed = null; };
  bar.onclick = e => { const b = e.target.closest('button'); if (b && !e.detail) press(b); };
  function press(b) {
    if (b.dataset.step) step(+b.dataset.step);
    else if ('all' in b.dataset) openPicker();
    else { const s = st(); setState({ mode: 'holiday', holiday: { ...(s.holiday || {}), theme: s.mode === 'holiday' ? s.holiday?.theme || 'auto' : s.mode, kick: Date.now() } }); show(); }
  }
  picker.onclick = e => {
    if (e.detail && performance.now() - openedAt < 350) return; // the tap that opened this
    const b = e.target.closest('button');
    if (b?.dataset.i) { closePicker(); go(+b.dataset.i); }
    else if (b) closePicker();
  };

  // Swipe or tap anywhere on the picture.
  let from = null;
  const ours = e => !e.target.closest('#bar, #picker, a');
  addEventListener('pointerdown', e => { from = ours(e) && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  addEventListener('pointercancel', () => { from = null; });
  addEventListener('pointerup', e => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 15) bar.classList.contains('on') ? hide() : show();
  });
  if (showNow) show();
  return { refresh: paint };
}
