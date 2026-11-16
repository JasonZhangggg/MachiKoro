import './style.css';
import { Vector3 } from 'three';
import { BUILDING_IDS, LANDMARK_IDS, isLandmark, type CardId } from '../shared/cards';
import { ROOM_CODE } from '../shared/protocol';
import { GameController } from './game';
import { saveName, savedName } from './net';
import { Stage } from './scene/stage';
import { renderThumbs } from './scene/thumbs';
import { World } from './scene/world';
import { thumbs } from './ui/dom';
import { Ui } from './ui/ui';
import { sound } from './sound';

const canvas = document.createElement('canvas');
canvas.id = 'scene';
document.body.prepend(canvas);
document.addEventListener('gesturestart', (e) => e.preventDefault());

const stage = new Stage(canvas);
const world = new World(stage);
let game: GameController | null = null;
let autoBotsFor: string | null = null;

const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => String.fromCharCode(65 + (b % 26))).join('');
const NAMES = ['Captain', 'Skipper', 'Deckhand', 'Navigator', 'Bosun', 'Lookout'];
const pickName = (n: string) => {
  const chosen = n.trim() || savedName();
  const name = chosen || `${NAMES[Math.floor(Math.random() * NAMES.length)]}`;
  if (!chosen) ui.promptName = true;
  saveName(name);
  ui.setName(name);
  return name;
};

const ui = new Ui({
  playBots: (n) => {
    pickName(n);
    const code = randomCode();
    autoBotsFor = code;
    location.hash = code;
  },
  create: (n) => {
    pickName(n);
    location.hash = randomCode();
  },
  join: (n, code) => {
    pickName(n);
    location.hash = code;
  },
  roll: (d) => game?.roll(d),
  keep: () => game?.keep(),
  rob: (t) => game?.rob(t),
  swap: (t, give, take) => game?.swap(t, give, take),
  give: (c) => game?.give(c),
  skip: () => game?.skip(),
  setVersion: (version) => game?.host({ t: 'version', version }),
  reroll: () => game?.reroll(),
  pass: () => game?.pass(),
  build: (c) => game?.build(c),
  preview: (c) => game?.previewCard(c),
  addBot: () => game?.host({ t: 'addBot' }),
  kick: (id) => game?.host({ t: 'kick', player: id }),
  rename: (n) => {
    saveName(n);
    ui.setName(n);
    game?.host({ t: 'rename', name: n });
  },
  start: () => game?.host({ t: 'start' }),
  rematch: () => game?.host({ t: 'rematch' }),
  home: () => {
    history.pushState(null, '', location.pathname);
    route();
  },
  recenter: () => stage.rig.releaseManual(),
  viewIsland: (id) => world.viewIsland(id),
  pan: (dx, dy) => stage.rig.panBy(dx, dy),
  nudge: () => game?.nudge(),
});
stage.rig.onManual = (on) => ui.setManualCamera(on);
world.dice.onImpact = (k) => sound.diceHit(k);
document.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest?.('button, .card')) sound.click();
});
ui.setName(savedName());
ui.onInsets = (x, y) => stage.rig.setInsets(x, y);
ui.updateInsets();

world.onHover = (info, x, y) => {
  const v = game?.view;
  if (!info || !v) return ui.hideTooltip();
  const owner = v.state.players.find((p) => p.id === info.island.playerId);
  if (!owner) return ui.hideTooltip();
  const count = isLandmark(info.card) ? (owner.landmarks.includes(info.card) ? 1 : 0) : owner.buildings[info.card];
  ui.showTooltip(info.card, owner.id === v.me ? 'You' : owner.name, count, x, y);
};
world.onTap = (info) => {
  if (!info) ui.hideTooltip();
};

function route() {
  const code = location.hash.slice(1).toUpperCase();
  if (ROOM_CODE.test(code)) {
    if (game?.code === code) return;
    game?.dispose();
    ui.mode('loading');
    const auto = autoBotsFor === code;
    autoBotsFor = null;
    game = new GameController(code, pickName(''), world, ui, {
      autoBots: auto,
      onSpectatorAutostart: () => {
        const next = randomCode();
        autoBotsFor = next;
        location.hash = next;
      },
    });
  } else {
    game?.dispose();
    game = null;
    ui.mode('home');
    ui.hideTooltip();
    world.showShowcase();
  }
}

window.addEventListener('hashchange', route);
route();
stage.start();

const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 300));
idle(() => {
  for (const [id, src] of renderThumbs(stage.renderer, [...LANDMARK_IDS, ...BUILDING_IDS])) thumbs.set(id, src);
  ui.refreshThumbs();
});

declare global {
  interface Window {
    __hl: unknown;
  }
}
window.__hl = {
  ui,
  stage,
  world,
  get view() {
    return game?.view ?? null;
  },
  lotScreen(pid: string, card: CardId) {
    const isl = world.island(pid);
    if (!isl) return null;
    const v = isl.lotWorld(card, new Vector3());
    v.y += 0.5;
    v.project(stage.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  },
  forceBuild(card: CardId) {
    game?.build(card, true);
  },
  get diceBusy() {
    return world.dice.busy;
  },
  get frames() {
    return stage.frames;
  },
  get pixelRatio() {
    return stage.pixelRatio;
  },
};
