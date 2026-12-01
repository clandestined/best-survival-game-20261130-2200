// Emberfall Vale — the browser boot: the loop, the screens, the sounds.
// The game itself lives in game.js; this file only runs it in a browser.

import { FIRE, MESSAGES } from './config.js';
import { createAudio, crackle, playSound } from './audio.js';
import { createGame, stepGame } from './game.js';
import { createInput } from './input.js';
import { cameraFor, drawWorld, objectiveFor, showToast, updateHUD } from './render.js';
import { runSelfTest } from './selftest.js';
import { createShotRunner } from './shots.js';
import { litFireNear } from './world.js';

const STEP = 1 / 60;
const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
const shotName = params.get('shot');
const selftest = params.get('selftest') === '1';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const input = createInput();
let state = createGame(seed);
state.input = input;
input.attach(canvas, () => audio.ensure());
window.__game = state;

// ---- overlays ----

function show(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}
function hide(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function startGame() {
  audio.ensure();
  state.screen = 'play';
  hide('overlay-title');
  hide('overlay-over');
  hide('overlay-win');
  showToast('Gather wood and stone — build a campfire before dark.');
}

function restart() {
  const fresh = createGame((Math.random() * 1e9) | 0);
  fresh.input = input;
  state = fresh;
  window.__game = state;
  startGame();
}

function fillEndOverlay(id, title, line) {
  const titleEl = document.querySelector(`#${id} h1`);
  if (titleEl) titleEl.textContent = title;
  const lineEl = document.querySelector(`#${id} .end-line`);
  if (lineEl) lineEl.textContent = line;
  const statsEl = document.querySelector(`#${id} .end-stats`);
  if (statsEl) {
    statsEl.textContent = `Days survived: ${state.world.day} · Wood gathered: ${state.stats.gathered} · Wolves driven off: ${state.stats.drivenOff}`;
  }
  show(id);
}

// ---- events: sounds, toasts, overlays ----

function handleEvents(events) {
  for (const e of events) {
    if (e && typeof e === 'object') continue; // wolfBite: handled as 'hurt' below.
    switch (e) {
      case 'dawn':
        showToast(MESSAGES.dawn);
        playSound(audio, 'dawn');
        break;
      case 'dusk':
        showToast(MESSAGES.dusk);
        playSound(audio, 'dusk');
        break;
      case 'night':
        showToast(MESSAGES.night);
        break;
      case 'wolves':
        showToast(MESSAGES.wolfNear);
        break;
      case 'rainStart':
        showToast(MESSAGES.rainStart);
        break;
      case 'rainEnd':
        showToast(MESSAGES.rainEnd);
        break;
      case 'fireOut':
        showToast(MESSAGES.fireOut);
        break;
      case 'cantFeed':
        showToast('No wood in your pack — gather some first.');
        playSound(audio, 'cantFeed');
        break;
      case 'feedFire':
        playSound(audio, 'feedFire');
        break;
      case 'cantSleep':
        showToast('Too early to sleep — wait for night.');
        playSound(audio, 'cantCraft');
        break;
      case 'cantSleepNoFire':
        showToast('Too dangerous to sleep without a lit campfire nearby.');
        playSound(audio, 'cantCraft');
        break;
      case 'wokenByWolf':
        showToast('A wolf’s bite wakes you!');
        break;
      case 'torchOut':
        showToast(MESSAGES.torchOut);
        break;
      case 'chop':
      case 'mine':
      case 'pick':
        state.stats.gathered += 1;
        playSound(audio, e);
        break;
      case 'wolfFled':
        state.stats.drivenOff += 1;
        playSound(audio, 'wolfFled');
        break;
      case 'hurt':
        playSound(audio, 'hurt');
        break;
      case 'win':
        playSound(audio, 'win');
        fillEndOverlay('overlay-win', 'You Survived the Vale', 'Dawn of day four. The ember never went out — and neither did you.');
        break;
      case 'lose':
        playSound(audio, 'lose');
        fillEndOverlay('overlay-over', 'The Vale Claims You', 'The dark was patient, and you were not. Press R to try again.');
        break;
      case 'swing':
      case 'hitWolf':
      case 'growl':
      case 'lunge':
      case 'eat':
      case 'craftFire':
      case 'craftTorch':
      case 'craftShelter':
      case 'cantCraft':
      case 'sleep':
        playSound(audio, e);
        break;
      default:
        break;
    }
  }
}

// ---- screenshot scenes: play the game forward, then freeze the frame ----

if (shotName) {
  hide('overlay-title');
  // Exact-fit frame: no page chrome, no credit line, just the game.
  document.body.style.padding = '0';
  const credit = document.getElementById('credit');
  if (credit) credit.style.display = 'none';
  state.screen = 'play';
  const advance = (dt) => {
    const evs = stepGame(state, input.read(), dt);
    // The end-of-run stat line counts what the scenes actually did.
    for (const e of evs) {
      if (e === 'chop' || e === 'mine' || e === 'pick') state.stats.gathered += 1;
      if (e === 'wolfFled') state.stats.drivenOff += 1;
    }
    input.endFrame();
  };
  const runner = createShotRunner(state, shotName, advance);
  let guard = 0;
  while (!runner.done && guard < 18000) {
    runner.step();
    guard += 1;
  }
  state.input.virtual = null;
  state.objective = objectiveFor(state);
  drawWorld(ctx, state);
  updateHUD(state);
  document.title = 'shot-ready';
} else if (selftest) {
  // Headless play-test: results land in #selftest and the document title.
  hide('overlay-title');
  runSelfTest();
} else {
  // ---- the live loop ----
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const inp = input.read();
    if (inp.mute) audio.toggleMute();
    if (state.screen === 'title' && inp.start) startGame();
    if ((state.screen === 'over' || state.screen === 'win') && inp.restart) restart();
    if (state.screen === 'play') {
      // Aim the hatchet at the mouse.
      const cam = cameraFor(state);
      const sx = state.player.x - cam.x;
      const sy = state.player.y - cam.y;
      const dx = inp.mouseX - sx;
      const dy = inp.mouseY - sy;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        state.player.aimX = dx / d;
        state.player.aimY = dy / d;
      }
      acc += dt;
      let first = true;
      while (acc >= STEP) {
        acc -= STEP;
        const stepInput = first
          ? inp
          : { ...inp, craft1: false, craft2: false, craft3: false, eat: false, swing: false, feed: false };
        first = false;
        handleEvents(stepGame(state, stepInput, STEP));
      }
      const nearFire = litFireNear(state.world, state.player.x, state.player.y, FIRE.lightRadius + 60);
      crackle(audio, !!nearFire, dt);
    }
    state.objective = objectiveFor(state);
    drawWorld(ctx, state);
    updateHUD(state);
    input.endFrame();
  }
  requestAnimationFrame(frame);
}
