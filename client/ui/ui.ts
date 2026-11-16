import { ICONS, RULESETS, VERSIONS, deckOf, isLandmark, type BuildingId, type CardId, type Ruleset, type Version } from '../../shared/cards';
import { sound } from '../sound';
import { NUDGE_EVERY_MS, NUDGE_STREAK_MS } from '../../shared/timing';
import { canBuild, diceAllowed, inMarket, previewIncome, priceOf, rules, tradeable, type Player, type PlayerId } from '../../shared/game';
import type { ViewModel } from '../game';
import { SEAT_COLORS } from '../scene/world';
import { blurbOf, cardFace, coin, dieFace, h, iconOf, kindOf, nameOf, rollsOf, setText, thumbs, toggle } from './dom';

export interface UiHandlers {
  playBots(name: string): void;
  create(name: string): void;
  join(name: string, code: string): void;
  roll(dice?: 1 | 2): void;
  keep(): void;
  reroll(): void;
  rob(target: PlayerId): void;
  swap(target: PlayerId, give: BuildingId, take: BuildingId): void;
  give(card: BuildingId): void;
  skip(): void;
  setVersion(v: Version): void;
  pass(): void;
  build(card: CardId): void;
  preview(card: CardId | null): void;
  addBot(): void;
  kick(id: PlayerId): void;
  rename(name: string): void;
  nudge(): void;
  start(): void;
  rematch(): void;
  home(): void;
  recenter(): void;
  /** Fly the camera to a player's island. */
  viewIsland(id: PlayerId): void;
  /** Pan the camera by a screen-space amount. */
  pan(dx: number, dy: number): void;
}

export type ToastTone = 'info' | 'good' | 'bad' | 'error' | 'big' | 'turn';

/** Every card a ruleset sells, in one list: landmarks first, then establishments by activation number. */
function marketOrder(r: Ruleset): CardId[] {
  const byRoll = [...r.buildingIds].sort((a, b) => r.buildings[a]!.rolls[0] - r.buildings[b]!.rolls[0] || r.buildings[a]!.cost - r.buildings[b]!.cost);
  return [...r.landmarkIds, ...byRoll];
}

type MarketFilter = 'all' | 'landmarks' | 'low' | 'high' | 'afford';
const FILTERS: { id: MarketFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'afford', label: 'Can build' },
  { id: 'landmarks', label: 'Landmarks' },
  { id: 'low', label: 'Rolls 1–6' },
  { id: 'high', label: 'Rolls 7–12' },
];

/** Market panel width on desktop: three cards across by default, resizable by dragging its edge. */
const MARKET_W = { min: 300, def: 480, max: 960 };

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

interface PanelEls {
  root: HTMLElement;
  name: HTMLElement;
  coins: HTMLElement;
  coinBox: HTMLElement;
  marks: HTMLElement[];
  badges: HTMLElement;
}

interface CardEls {
  root: HTMLButtonElement;
  foot: HTMLElement;
  supply: HTMLElement;
  owned: HTMLElement;
  cost: HTMLElement;
  tiers: HTMLElement[];
}

const COARSE = window.matchMedia('(pointer: coarse)').matches;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPARK_COLORS = ['#f2c14e', '#e05a43', '#4f9fd8', '#5fae5f'];

/** Restarts a one-shot CSS animation class. */
function restart(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function bell(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'bell');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute('d', 'M12 3a6 6 0 0 0-6 6v4.5L4 17h16l-2-3.5V9a6 6 0 0 0-6-6z');
  body.setAttribute('fill', '#f2c14e');
  body.setAttribute('stroke', 'currentColor');
  body.setAttribute('stroke-width', '2');
  body.setAttribute('stroke-linejoin', 'round');
  const clapper = document.createElementNS(SVG_NS, 'path');
  clapper.setAttribute('d', 'M9.5 19.5a2.5 2.5 0 0 0 5 0');
  clapper.setAttribute('fill', 'none');
  clapper.setAttribute('stroke', 'currentColor');
  clapper.setAttribute('stroke-width', '2');
  clapper.setAttribute('stroke-linecap', 'round');
  svg.append(body, clapper);
  return svg;
}
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

export class Ui {
  readonly root = h('div', { id: 'ui' });
  private home: HTMLElement;
  private homeName: HTMLInputElement;
  private homeCode: HTMLInputElement;
  private topbar: HTMLElement;
  private recenterBtn: HTMLElement;
  private muteBtn: HTMLElement;
  private roomChip: HTMLElement;
  private netDot: HTMLElement;
  private netText: HTMLElement;
  private marketBtn: HTMLButtonElement;
  private playersEl: HTMLElement;
  private panels = new Map<PlayerId, PanelEls>();
  private panelKey = '';
  private lobby: HTMLElement;
  private lobbyList: HTMLElement;
  private lobbyName: HTMLInputElement;
  /** Set when the player's name was picked for them, so the lobby asks them to choose one. */
  promptName = false;
  private lobbyKey = '';
  private lobbyHost: HTMLElement;
  private lobbyWait: HTMLElement;
  private startBtn: HTMLButtonElement;
  private addBotBtn: HTMLButtonElement;
  private bar: HTMLElement;
  private status: HTMLElement;
  private sub: HTMLElement;
  private btns: Record<'roll1' | 'roll2' | 'keep' | 'reroll' | 'skip' | 'pass' | 'nudge' | 'market', HTMLButtonElement>;
  /** Rival buttons for the TV Station. */
  private robRow: HTMLElement;
  private robKey = '';
  private lobbyOpts: HTMLElement;
  private versionBtns = new Map<Version, HTMLButtonElement>();
  /** The version the market grid was built for. */
  private gridVersion: Version | null = null;
  private filter: MarketFilter = (FILTERS.some((f) => f.id === stored('hl-filter')) ? stored('hl-filter') : 'all') as MarketFilter;
  private filterBtns = new Map<MarketFilter, HTMLButtonElement>();
  private filterBar: HTMLElement;
  private emptyNote: HTMLElement;
  private marketW = Math.min(MARKET_W.max, Math.max(MARKET_W.min, Number(stored('hl-market-w')) || MARKET_W.def));
  private swapEl: HTMLElement;
  private swapKey = '';
  private swapGive: BuildingId | null = null;
  private swapTake: { target: PlayerId; card: BuildingId } | null = null;
  /** Sender-side nudge state: when the next one may fire, whether a press is queued, and the current streak. */
  private nudge = { readyAt: 0, queued: false, timer: 0, target: '' as PlayerId | '', combo: 0, lastAt: 0, hideTimer: 0 };
  private nudgeLabel: HTMLElement;
  private nudgeCombo: HTMLElement;
  private titleFlash = 0;
  private readout: HTMLElement;
  private market: HTMLElement;
  private marketCoins: HTMLElement;
  private marketHint: HTMLElement;
  private cards = new Map<CardId, CardEls>();
  private marketTab: 'build' | 'odds' = 'build';
  private tabBtns: Record<'build' | 'odds', HTMLButtonElement>;
  private odds: HTMLElement;
  private oddsKey = '';
  private grid: HTMLElement;
  private toasts: HTMLElement;
  private logEl: HTMLElement;
  private tooltip: HTMLElement;
  private over: HTMLElement;
  private marketOpen = !isMobile();
  private marketAuto = false;
  private hoverCard: CardId | null = null;
  private v: ViewModel | null = null;
  private lastTurnKey = '';
  onInsets: (x: number, y: number) => void = () => {};

  constructor(private hnd: UiHandlers) {
    this.homeName = h('input', { class: 'input', maxlength: 16, placeholder: 'Captain name', autocomplete: 'nickname', 'aria-label': 'Your name', enterkeyhint: 'go' });
    this.homeCode = h('input', { class: 'input code', maxlength: 4, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, 'aria-label': 'Room code', enterkeyhint: 'go' });
    this.homeCode.addEventListener('input', () => (this.homeCode.value = this.homeCode.value.toUpperCase().replace(/[^A-Z]/g, '')));
    const join = () => this.homeCode.value.length === 4 ? hnd.join(this.nameVal(), this.homeCode.value) : this.shakeEl(this.homeCode);
    this.homeCode.addEventListener('keydown', (e) => e.key === 'Enter' && join());
    this.homeName.addEventListener('keydown', (e) => e.key === 'Enter' && hnd.playBots(this.nameVal()));
    this.home = h('section', { class: 'home' },
      h('div', { class: 'home-card' },
        h('h1', null, 'Harborlight'),
        h('p', { class: 'tag' }, 'Roll the dice, grow a little harbor town, and light all your landmarks before your rivals.'),
        h('label', { class: 'field' }, h('span', null, 'Your name'), this.homeName),
        h('button', { class: 'btn primary big', 'data-act': 'bots', onclick: () => hnd.playBots(this.nameVal()) }, 'Play vs bots'),
        h('div', { class: 'or' }, h('span', null, 'or play with friends')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', 'data-act': 'create', onclick: () => hnd.create(this.nameVal()) }, 'Create room'),
          h('div', { class: 'join' }, this.homeCode, h('button', { class: 'btn', 'data-act': 'join', onclick: join }, 'Join')),
        ),
      ),
    );

    this.roomChip = h('button', { class: 'chip room', title: 'Copy invite link', onclick: () => this.copyInvite() });
    this.netDot = h('i', { class: 'dot' });
    this.netText = h('span', { class: 'net-text' });
    this.marketBtn = h('button', { class: 'chip', onclick: () => this.toggleMarket(), title: 'Market (M)' }, 'Market');
    this.recenterBtn = h('button', { class: 'chip recenter', onclick: () => hnd.recenter(), title: 'Recenter camera (C)' }, '◎ Recenter');
    this.muteBtn = h('button', { class: 'chip icon', onclick: () => this.toggleMute(), title: 'Sound on or off' });
    this.renderMute();
    this.topbar = h('header', { class: 'topbar' },
      h('button', { class: 'chip icon', title: 'Leave to home', 'aria-label': 'Home', onclick: () => hnd.home() }, '⌂'),
      this.roomChip,
      h('span', { class: 'chip net' }, this.netDot, this.netText),
      h('span', { class: 'spacer' }),
      this.recenterBtn,
      this.muteBtn,
      this.marketBtn,
    );
    this.playersEl = h('div', { class: 'players' });

    this.lobbyList = h('ul', { class: 'lobby-list' });
    this.lobbyName = h('input', { class: 'input name-edit', maxlength: '16', 'aria-label': 'Your name', autocomplete: 'nickname', enterkeyhint: 'done' }) as HTMLInputElement;
    const commitName = () => {
      const n = this.lobbyName.value.trim();
      if (n) hnd.rename(n);
    };
    this.lobbyName.addEventListener('change', commitName);
    this.lobbyName.addEventListener('keydown', (e) => e.key === 'Enter' && this.lobbyName.blur());
    this.addBotBtn = h('button', { class: 'btn', onclick: () => hnd.addBot() }, '+ Add bot');
    this.startBtn = h('button', { class: 'btn primary', 'data-act': 'start', onclick: () => hnd.start() }, 'Start game');
    this.lobbyHost = h('div', { class: 'row' }, this.addBotBtn, this.startBtn);
    this.lobbyWait = h('p', { class: 'muted wait' }, 'Waiting for the host to start…');
    const versions = (Object.keys(VERSIONS) as Version[]).map((v) => {
      const btn = h('button', { class: 'version', role: 'radio', 'data-version': v, onclick: () => hnd.setVersion(v) },
        h('b', null, VERSIONS[v].name), h('span', null, VERSIONS[v].blurb), h('em', null, `${RULESETS[v].maxPlayers === 5 ? '2–5' : '2–4'} players`));
      this.versionBtns.set(v, btn);
      return btn;
    });
    this.lobbyOpts = h('div', { class: 'versions', role: 'radiogroup', 'aria-label': 'Rules' }, versions);
    this.lobby = h('section', { class: 'lobby panel' },
      h('h2', null, 'Harbor lobby'),
      h('div', { class: 'invite' },
        h('span', { class: 'muted' }, 'Room code'),
        h('strong', { class: 'code-big' }),
        h('button', { class: 'btn small', onclick: () => this.copyInvite() }, 'Copy invite link'),
      ),
      this.lobbyList,
      this.lobbyOpts,
      this.lobbyHost,
      this.lobbyWait,
    );

    const b = (label: string, act: string, fn: () => void, cls = '') => h('button', { class: `btn ${cls}`, 'data-act': act, onclick: fn }, label);
    this.btns = {
      roll1: b('Roll 1 die', 'roll1', () => hnd.roll(1), 'primary'),
      roll2: b('Roll 2 dice', 'roll2', () => hnd.roll(2), 'primary'),
      keep: b('Keep', 'keep', () => hnd.keep(), 'primary'),
      reroll: b('Reroll', 'reroll', () => hnd.reroll()),
      skip: b('Skip', 'skip', () => hnd.skip()),
      pass: b('Pass', 'pass', () => hnd.pass()),
      nudge: b('', 'nudge', () => this.pressNudge(), 'nudge-btn'),
      market: b('Market', 'market', () => this.toggleMarket(), 'ghost market-toggle'),
    };
    this.nudgeLabel = h('span', { class: 'nudge-label' }, 'Nudge');
    this.nudgeCombo = h('span', { class: 'combo hidden', 'aria-hidden': 'true' });
    this.btns.nudge.append(bell(), this.nudgeLabel, this.nudgeCombo);
    this.status = h('div', { class: 'status' });
    this.sub = h('div', { class: 'sub' });
    this.readout = h('div', { class: 'readout' });
    this.robRow = h('div', { class: 'rob-row' });
    this.bar = h('section', { class: 'bar' },
      this.readout,
      h('div', { class: 'bar-text' }, this.status, this.sub),
      h('div', { class: 'bar-btns' }, this.robRow, Object.values(this.btns)),
    );
    this.swapEl = h('section', { class: 'swap panel', 'aria-label': 'Business Center' });

    this.marketCoins = coin(0, 'big market-coins');
    this.marketCoins.replaceChildren(h('i'), h('span'));
    this.marketHint = h('div', { class: 'market-hint muted' });
    const grid = (this.grid = h('div', { class: 'market-grid' }));
    this.filterBar = h('div', { class: 'filters', role: 'toolbar', 'aria-label': 'Filter cards' }, FILTERS.map((f) => {
      const btn = h('button', { class: 'filter', 'data-filter': f.id, 'aria-pressed': 'false', onclick: () => this.setFilter(f.id) }, f.label);
      this.filterBtns.set(f.id, btn);
      return btn;
    }));
    this.emptyNote = h('p', { class: 'market-empty muted hidden' }, 'Nothing matches right now.');
    const resize = h('div', { class: 'market-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize market', title: 'Drag to resize · double-click to reset' });
    resize.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      resize.setPointerCapture(e.pointerId);
      resize.classList.add('dragging');
      const move = (ev: PointerEvent) => this.setMarketWidth(window.innerWidth - ev.clientX - 12);
      const up = () => {
        resize.classList.remove('dragging');
        resize.removeEventListener('pointermove', move);
        resize.removeEventListener('pointerup', up);
        resize.removeEventListener('pointercancel', up);
        store('hl-market-w', String(this.marketW));
      };
      resize.addEventListener('pointermove', move);
      resize.addEventListener('pointerup', up);
      resize.addEventListener('pointercancel', up);
    });
    resize.addEventListener('dblclick', () => {
      this.setMarketWidth(MARKET_W.def);
      store('hl-market-w', String(this.marketW));
    });
    const tab = (k: 'build' | 'odds', label: string) => h('button', { class: 'tab', role: 'tab', 'data-tab': k, onclick: () => this.setTab(k) }, label);
    this.tabBtns = { build: tab('build', 'Market'), odds: tab('odds', 'Odds') };
    this.odds = h('div', { class: 'odds hidden', role: 'tabpanel', 'aria-label': 'Roll odds' });
    this.odds.addEventListener('pointerleave', () => this.hoverOddsRow(null));
    this.market = h('aside', { class: 'market' },
      h('div', { class: 'market-head' },
        h('div', { class: 'grip' }),
        h('div', { class: 'tabs', role: 'tablist' }, this.tabBtns.build, this.tabBtns.odds),
        this.marketCoins,
        h('button', { class: 'chip icon close', 'aria-label': 'Close market', onclick: () => this.toggleMarket(false) }, '✕'),
      ),
      this.filterBar,
      this.marketHint,
      grid,
      this.emptyNote,
      this.odds,
      resize,
    );
    this.setMarketWidth(this.marketW);

    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.logEl = h('ol', { class: 'log' });
    this.tooltip = h('div', { class: 'tooltip' });
    this.over = h('section', { class: 'over' });

    this.root.append(this.home, this.topbar, this.playersEl, this.lobby, this.bar, this.swapEl, this.market, this.toasts, this.logEl, this.tooltip, this.over);
    document.body.append(this.root);
    document.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('resize', () => this.updateInsets());
    this.mode('home');
  }

  private nameVal() {
    return this.homeName.value.trim();
  }

  setName(n: string) {
    this.homeName.value = n;
  }

  /** Which top-level layer is visible. */
  mode(m: 'home' | 'lobby' | 'game' | 'loading') {
    const changed = this.root.dataset.mode !== m;
    this.root.dataset.mode = m;
    if (changed) this.updateInsets();
    if (m === 'home') {
      this.over.classList.remove('show');
      this.tooltip.classList.remove('show');
      this.panelKey = '';
      this.lobbyKey = '';
      this.logEl.replaceChildren();
      this.readout.replaceChildren();
      this.lastTurnKey = '';
    }
  }

  /** Rebuilds the market cards when the game's version changes: each version sells different cards. */
  private buildGrid(r: Ruleset) {
    if (this.gridVersion === r.version) return;
    this.gridVersion = r.version;
    this.cards.clear();
    const els: HTMLElement[] = [];
    for (const id of marketOrder(r)) {
      const supply = h('span', { class: 'supply' });
      const owned = h('span', { class: 'owned' });
      const foot = h('div', { class: 'foot' }, supply, owned);
      const face = cardFace(r, id, isLandmark(id) ? r.landmarks[id]!.costs[0] : r.buildings[id]!.cost);
      const root = h('button', { class: 'card', 'data-card': id }, face, foot);
      root.addEventListener('click', () => this.hnd.build(id));
      root.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.cardHover(id));
      root.addEventListener('pointerleave', () => this.cardHover(null));
      root.addEventListener('focus', () => this.cardHover(id));
      root.addEventListener('blur', () => this.cardHover(null));
      els.push(root);
      const cost = face.querySelector<HTMLElement>('.cost')!;
      this.cards.set(id, { root, foot, supply, owned, cost, tiers: [...face.querySelectorAll<HTMLElement>('.tiers span')] });
    }
    this.grid.replaceChildren(...els);
  }

  private setFilter(f: MarketFilter) {
    this.filter = f;
    store('hl-filter', f);
    this.grid.scrollTop = 0;
    if (this.v) this.render(this.v);
  }

  private setMarketWidth(w: number) {
    this.marketW = Math.round(Math.min(MARKET_W.max, window.innerWidth * 0.7, Math.max(MARKET_W.min, w)));
    this.root.style.setProperty('--mw', `${this.marketW}px`);
    this.updateInsets();
  }

  refreshThumbs() {
    for (const [id, els] of this.cards) {
      const t = els.root.querySelector<HTMLElement>('.thumb');
      const src = thumbs.get(id);
      if (t && src) t.style.backgroundImage = `url(${src})`;
    }
  }

  // ---- rendering -----------------------------------------------------------------------------

  render(v: ViewModel) {
    this.v = v;
    const s = v.state;
    const inLobby = s.phase.t === 'lobby';
    this.mode(inLobby ? 'lobby' : 'game');
    setText(this.roomChip, `Room ${v.code}`);
    this.netDot.className = `dot ${v.status}`;
    setText(this.netText, v.status === 'open' ? `${v.latency || '–'} ms` : v.status === 'connecting' ? 'Connecting…' : 'Reconnecting…');
    this.renderPlayers(v);
    if (inLobby) this.renderLobby(v);
    else {
      this.renderBar(v);
      this.renderSwap(v);
      this.renderMarket(v);
      this.renderOdds(v);
    }
  }

  private renderPlayers(v: ViewModel) {
    const s = v.state;
    const goal = rules(s).goal;
    const key = `${s.players.map((p) => p.id).join('|')}#${goal}`;
    if (key !== this.panelKey) {
      this.panelKey = key;
      this.playersEl.style.setProperty('--n', String(s.players.length));
      this.panels.clear();
      this.playersEl.replaceChildren(...s.players.map((p) => this.makePanel(p, goal)));
    }
    s.players.forEach((p, i) => {
      const el = this.panels.get(p.id)!;
      setText(el.name, p.name);
      setText(el.coins, p.coins);
      toggle(el.root, 'active', s.phase.t !== 'lobby' && s.phase.t !== 'over' && i === s.current);
      toggle(el.root, 'me', p.id === v.me);
      toggle(el.root, 'winner', s.phase.t === 'over' && s.phase.winner === p.id);
      el.marks.forEach((m, k) => {
        const l = p.landmarks[k];
        toggle(m, 'on', !!l);
        m.title = l ? nameOf(l) : 'Landmark not built yet';
      });
      const badges = [p.id === v.me ? 'You' : '', p.id === s.hostId ? 'Host' : '', p.isBot ? 'Bot' : '', !p.connected && !p.isBot ? 'Away' : ''].filter(Boolean).join(' · ');
      setText(el.badges, badges);
    });
  }

  private makePanel(p: Player, goal: number): HTMLElement {
    const name = h('span', { class: 'pname' });
    const coins = h('b');
    const coinBox = h('span', { class: 'coin big' }, h('i'), coins);
    const marks = Array.from({ length: goal }, () => h('i', { class: 'mark' }));
    const badges = h('span', { class: 'badges' });
    const root = h('button', { class: 'pp', style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}`, title: `View ${p.name}’s island`, onclick: () => this.hnd.viewIsland(p.id) },
      h('div', { class: 'pp-top' }, h('i', { class: 'seat' }), name),
      h('div', { class: 'pp-mid' }, coinBox, h('span', { class: 'marks', title: 'Landmarks built' }, marks)),
      badges,
    );
    this.panels.set(p.id, { root, name, coins, coinBox, marks, badges });
    return root;
  }

  private renderLobby(v: ViewModel) {
    const s = v.state;
    const isHost = v.me !== null && s.hostId === v.me;
    const seats = rules(s).maxPlayers;
    setText(this.lobby.querySelector('.code-big')!, v.code);
    const me = s.players.find((p) => p.id === v.me);
    if (me && document.activeElement !== this.lobbyName) this.lobbyName.value = me.name;
    // Own name stays out of the key: rebuilding the list would steal focus from the name field mid-edit.
    const key = `${isHost}|${seats}|${s.players.map((p) => `${p.id}:${p.connected}:${p.id === v.me ? '' : p.name}`).join(',')}`;
    if (key !== this.lobbyKey) {
      this.lobbyKey = key;
      this.lobbyList.replaceChildren(...s.players.map((p) => h('li', { style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}` },
        h('i', { class: 'seat' }),
        p.id === v.me
          ? h('label', { class: 'pname mine' }, this.lobbyName, h('em', null, 'you · tap to rename'))
          : h('span', { class: 'pname' }, p.name),
        h('span', { class: 'muted' }, [p.id === s.hostId ? 'Host' : '', p.isBot ? 'Bot' : '', !p.connected && !p.isBot ? 'Away' : ''].filter(Boolean).join(' · ')),
        isHost && p.id !== v.me ? h('button', { class: 'chip icon', 'aria-label': `Remove ${p.name}`, onclick: () => this.hnd.kick(p.id) }, '✕') : null,
      )), ...Array.from({ length: Math.max(0, seats - s.players.length) }, () => h('li', { class: 'empty' }, h('i', { class: 'seat' }), h('span', { class: 'muted' }, 'Open seat'))));
    }
    if (me && this.promptName) {
      this.promptName = false;
      this.lobbyName.focus();
      this.lobbyName.select();
    }
    toggle(this.lobbyHost, 'hidden', !isHost);
    toggle(this.lobbyWait, 'hidden', isHost);
    if (v.me === null) setText(this.lobbyWait, 'Room is full — you are watching.');
    this.addBotBtn.disabled = s.players.length >= seats;
    for (const [ver, btn] of this.versionBtns) {
      const on = s.version === ver;
      toggle(btn, 'on', on);
      btn.setAttribute('aria-checked', String(on));
      const tooMany = s.players.length > RULESETS[ver].maxPlayers;
      btn.disabled = !isHost || tooMany;
      btn.title = tooMany ? `Up to ${RULESETS[ver].maxPlayers} players` : isHost ? '' : 'The host picks the rules';
    }
    this.startBtn.disabled = s.players.length < 2;
    setText(this.startBtn, s.players.length < 2 ? 'Need 2 players' : `Start ${VERSIONS[s.version].name}`);
  }

  private renderBar(v: ViewModel) {
    const s = v.state;
    const cur = s.players[s.current];
    const me = s.players.find((p) => p.id === v.me);
    const mine = !!me && cur?.id === me.id;
    const ph = s.phase;
    const live = mine && !v.busy && v.status === 'open';
    const show = (k: keyof typeof this.btns, on: boolean, enabled = live) => {
      toggle(this.btns[k], 'hidden', !on);
      this.btns[k].disabled = !enabled;
    };
    const two = !!me && diceAllowed(s, me).includes(2);
    const choosing = mine && ph.t === 'choose' ? rules(s).buildings[ph.card]?.effect.t ?? null : null;
    show('roll1', mine && ph.t === 'roll');
    show('roll2', mine && ph.t === 'roll' && two);
    show('keep', mine && ph.t === 'confirm');
    show('reroll', mine && ph.t === 'confirm');
    show('skip', choosing === 'swap');
    show('pass', mine && (ph.t === 'build' || ph.t === 'setup'));
    setText(this.btns.pass, ph.t === 'setup' ? 'Skip' : 'Pass');
    this.renderRob(v, choosing === 'robOne', live);
    const canNudge = !!me && !mine && !!cur && !cur.isBot && ph.t !== 'lobby' && ph.t !== 'over';
    show('nudge', canNudge, true);
    const target = canNudge && cur ? cur.id : '';
    if (target !== this.nudge.target) {
      this.nudge.target = target;
      this.nudge.queued = false;
      this.nudge.combo = 0;
      toggle(this.nudgeCombo, 'hidden', true);
    }
    if (canNudge && cur) {
      setText(this.nudgeLabel, `Nudge ${cur.name}`);
      this.btns.nudge.setAttribute('aria-label', `Nudge ${cur.name} to hurry up`);
    }
    show('market', true, true);
    toggle(this.btns.roll1, 'primary', !two);
    toggle(this.btns.roll1, 'pending', v.pending === 'roll');

    const turnKey = `${s.turn}:${cur?.id}:${ph.t === 'setup' ? ph.round : ''}`;
    if (turnKey !== this.lastTurnKey) {
      this.lastTurnKey = turnKey;
      this.bar.classList.remove('flash');
      void this.bar.offsetWidth;
      this.bar.classList.add('flash');
    }
    let status = '', sub = '';
    if (ph.t === 'over') {
      const w = s.players.find((p) => p.id === ph.winner);
      status = w?.id === v.me ? 'You win!' : `${w?.name ?? 'Someone'} wins`;
    } else if (!me) {
      status = `Watching · ${cur?.name ?? ''}’s turn`;
    } else if (!mine) {
      status = ph.t === 'setup' ? `Opening round ${ph.round} of 3 · ${cur?.name ?? '…'} is building…` : `Waiting for ${cur?.name ?? '…'}…`;
      sub = [cur?.isBot ? 'Bot is thinking' : !cur?.connected ? 'They are away — autoplay soon' : '', COARSE ? 'Tap a player to see their island' : 'Click a player (or 1–5) to see their island · right-drag pans'].filter(Boolean).join(' · ');
    } else if (v.pending) {
      status = v.pending === 'roll' ? 'Rolling…' : v.pending === 'build' ? 'Building…' : '…';
    } else if (v.busy) {
      status = 'Collecting income…';
    } else if (ph.t === 'setup') {
      status = `Opening round ${ph.round} of 3: build one establishment`;
      sub = this.hoverCard ? hintFor(rules(s), this.hoverCard) : `You have ${me.coins} coins · no dice yet · P to skip`;
    } else if (ph.t === 'roll') {
      status = 'Your turn — roll!';
      sub = COARSE ? (two ? 'One die for 1–6, two dice for 2–12' : 'Tap Roll to throw the die') : two ? 'Space rolls 2 dice · Shift+Space rolls 1 · O shows the odds' : 'Press Space to roll';
    } else if (ph.t === 'confirm') {
      status = `You rolled ${ph.dice.reduce((a, b) => a + b, 0)} — keep it?`;
      sub = 'Observatory: one reroll per turn (K keep · R reroll)';
    } else if (ph.t === 'choose') {
      const def = rules(s).buildings[ph.card]!;
      if (def.effect.t === 'robOne') {
        status = `${def.name}: take ${def.effect.amount} from…`;
        sub = 'Pick a rival';
      } else {
        status = `${def.name}: swap an establishment?`;
        sub = 'Pick one of yours and one of a rival’s, or skip';
      }
    } else if (ph.t === 'give') {
      status = `Moving Company: give an establishment to ${s.players.find((p) => p.id === ph.to)?.name ?? 'your right'}`;
      sub = 'You rolled doubles, so one of yours moves to the player on your right';
    } else if (ph.t === 'build') {
      status = 'Build something, or pass';
      sub = this.hoverCard ? hintFor(rules(s), this.hoverCard) : `You have ${me.coins} coins · P to pass`;
    }
    setText(this.status, status);
    setText(this.sub, sub);
    toggle(this.bar, 'mine', mine);
    const building = ph.t === 'build' || ph.t === 'setup';
    toggle(this.root, 'my-build', live && building);

    if (isMobile() && live && building && !this.marketOpen && !this.marketAuto) {
      this.marketAuto = true;
      this.marketTab = 'build';
      this.toggleMarket(true);
      requestAnimationFrame(() => this.grid.querySelector('[data-state=buy]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
    if (!(mine && building) && this.marketAuto) {
      this.marketAuto = false;
      if (isMobile()) this.toggleMarket(false);
    }
  }

  private renderRob(v: ViewModel, on: boolean, live: boolean) {
    const s = v.state;
    const rivals = on ? s.players.filter((p) => p.id !== v.me) : [];
    const key = `${on}|${live}|${rivals.map((p) => `${p.id}:${p.coins}`).join(',')}`;
    if (key === this.robKey) return;
    this.robKey = key;
    this.robRow.replaceChildren(...rivals.map((p) => {
      const btn = h('button', { class: 'btn rob', 'data-act': 'rob', style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}`, onclick: () => this.hnd.rob(p.id) },
        h('i', { class: 'seat' }), h('span', { class: 'pname' }, p.name), coin(p.coins));
      btn.disabled = !live;
      return btn;
    }));
  }

  /** The Business Center picker (one of yours for one of a rival's) and the Moving Company picker (one of yours to give away). */
  private renderSwap(v: ViewModel) {
    const s = v.state;
    const ph = s.phase;
    const me = s.players.find((p) => p.id === v.me);
    const mine = !!me && s.players[s.current]?.id === me.id && !v.busy && v.status === 'open';
    const swapping = mine && ph.t === 'choose' && rules(s).buildings[ph.card]?.effect.t === 'swap';
    const giving = mine && ph.t === 'give';
    toggle(this.swapEl, 'show', swapping || giving);
    if (!(swapping || giving) || !me) {
      this.swapKey = '';
      this.swapGive = null;
      this.swapTake = null;
      return;
    }
    const r = rules(s);
    const rivals = s.players.filter((p) => p !== me);
    if (this.swapGive && !tradeable(s, me).includes(this.swapGive)) this.swapGive = null;
    const tk = this.swapTake;
    if (tk && !tradeable(s, rivals.find((x) => x.id === tk.target) ?? me).includes(tk.card)) this.swapTake = null;
    const key = `${s.seq}|${ph.t}|${this.swapGive}|${this.swapTake?.target}:${this.swapTake?.card}`;
    if (key === this.swapKey) return;
    this.swapKey = key;
    const chip = (p: Player, card: BuildingId, selected: boolean, pick: () => void) =>
      h('button', { class: `swap-card kind-${r.buildings[card]?.kind}${selected ? ' sel' : ''}`, 'data-card': card, 'aria-pressed': String(selected), title: blurbOf(r, card), onclick: pick },
        h('span', { class: 'swap-thumb', style: thumbs.get(card) ? `background-image:url(${thumbs.get(card)})` : '' }),
        h('span', { class: 'swap-name' }, `${ICONS[r.buildings[card]!.icon].emoji} ${nameOf(card)}`),
        p.buildings[card] > 1 ? h('span', { class: 'chip-num' }, `×${p.buildings[card]}`) : null,
      );
    const rerender = () => this.v && this.renderSwap(this.v);
    const mineGroup = (label: string) => h('div', { class: 'swap-group' },
      h('div', { class: 'swap-label' }, label),
      h('div', { class: 'swap-cards' }, tradeable(s, me).map((c) => chip(me, c, this.swapGive === c, () => {
        this.swapGive = this.swapGive === c ? null : c;
        rerender();
      }))),
    );

    if (giving && ph.t === 'give') {
      const to = s.players.find((p) => p.id === ph.to);
      const go = h('button', { class: 'btn primary', 'data-act': 'give', onclick: () => this.swapGive && this.hnd.give(this.swapGive) },
        this.swapGive ? `Give ${nameOf(this.swapGive)} to ${to?.name ?? ''}` : 'Pick one to give');
      go.disabled = !this.swapGive;
      this.swapEl.replaceChildren(
        h('h3', null, 'Moving Company'),
        h('p', { class: 'muted' }, `You rolled doubles. One of your establishments must go to ${to?.name ?? 'the player on your right'}.`),
        mineGroup('You give'),
        h('div', { class: 'row' }, go),
      );
      return;
    }

    const go = h('button', { class: 'btn primary', 'data-act': 'swap', onclick: () => {
      if (this.swapGive && this.swapTake) this.hnd.swap(this.swapTake.target, this.swapGive, this.swapTake.card);
    } }, this.swapGive && this.swapTake ? `Swap ${nameOf(this.swapGive)} for ${nameOf(this.swapTake.card)}` : 'Pick one of each');
    go.disabled = !(this.swapGive && this.swapTake);
    this.swapEl.replaceChildren(
      h('h3', null, r.buildings[(ph as { card: BuildingId }).card]?.name ?? 'Trade'),
      h('p', { class: 'muted' }, s.version === 'v1' ? 'Swap one of your buildings for one of a rival’s. Grand buildings stay put.' : 'Swap one of your establishments, even this one, for one a rival owns.'),
      mineGroup('You give'),
      ...rivals.map((rv) => h('div', { class: 'swap-group', style: `--seat:${SEAT_COLORS[rv.seat % SEAT_COLORS.length]}` },
        h('div', { class: 'swap-label' }, h('i', { class: 'seat' }), `You take from ${rv.name}`),
        h('div', { class: 'swap-cards' }, tradeable(s, rv).length ? tradeable(s, rv).map((c) => {
          const sel = this.swapTake?.target === rv.id && this.swapTake.card === c;
          return chip(rv, c, sel, () => {
            this.swapTake = sel ? null : { target: rv.id, card: c };
            rerender();
          });
        }) : h('span', { class: 'muted' }, 'Nothing to take')),
      )),
      h('div', { class: 'row' }, go, h('button', { class: 'btn', 'data-act': 'skip', onclick: () => this.hnd.skip() }, 'Skip')),
    );
  }

  private setTab(k: 'build' | 'odds') {
    this.marketTab = k;
    this.oddsKey = '';
    if (!this.marketOpen) this.toggleMarket(true);
    else if (this.v) this.render(this.v);
  }

  /**
   * The Odds tab: one row per number with the chance of rolling it on one die and on two dice side by side,
   * and what it pays you if you roll it. Hovering (or tapping) a row explains that roll in full.
   */
  private renderOdds(v: ViewModel) {
    const odds = this.marketTab === 'odds';
    for (const k of ['build', 'odds'] as const) {
      toggle(this.tabBtns[k], 'on', this.marketTab === k);
      this.tabBtns[k].setAttribute('aria-selected', String(this.marketTab === k));
    }
    toggle(this.grid, 'hidden', odds);
    toggle(this.marketHint, 'hidden', odds);
    toggle(this.filterBar, 'hidden', odds);
    if (odds) toggle(this.emptyNote, 'hidden', true);
    toggle(this.odds, 'hidden', !odds);
    if (!odds || !this.marketOpen) return;
    const s = v.state;
    const key = `${s.seq}|${v.me}|${s.phase.t}`;
    if (key === this.oddsKey) return;
    this.oddsKey = key;

    const r = rules(s);
    const me = s.players.find((p) => p.id === v.me) ?? null;
    const meIdx = me ? s.players.indexOf(me) : -1;
    const canTwo = !!me && diceAllowed(s, me).includes(2);
    const one = (n: number) => (n >= 1 && n <= 6 ? 1 / 6 : 0);
    const two = (n: number) => (n >= 2 && n <= 12 ? (6 - Math.abs(7 - n)) / 36 : 0);
    const asRoller = (idx: number, n: number) => (me && idx >= 0 ? previewIncome({ ...s, current: idx }, n)[me.id] ?? 0 : 0);
    const rivalsIdx = s.players.map((_, i) => i).filter((i) => i !== meIdx);
    const pct = (p: number) => (p ? `${Math.round(p * 100)}%` : '');
    const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

    let ev1 = 0, ev2 = 0;
    const rows: HTMLElement[] = [];
    const info = new Map<number, { own: number; rival: number; fires: { id: BuildingId; who: string; n: number }[] }>();
    for (let n = 1; n <= 12; n++) {
      const own = asRoller(meIdx, n);
      const theirs = rivalsIdx.map((i) => asRoller(i, n));
      const rival = theirs.length ? Math.round((theirs.reduce((a, b) => a + b, 0) / theirs.length) * 10) / 10 : 0;
      ev1 += one(n) * own;
      ev2 += two(n) * own;
      const fires = r.buildingIds.filter((b) => r.buildings[b]!.rolls.includes(n)).flatMap((b) =>
        s.players.filter((p) => p.buildings[b] > 0).map((p) => ({ id: b, who: p.id === v.me ? 'Your' : `${p.name}’s`, n: p.buildings[b] })));
      info.set(n, { own, rival, fires });
      const row = h('div', { class: 'od-row', role: 'row', tabindex: '0', 'data-n': String(n) },
        h('b', { class: 'od-n', role: 'rowheader' }, String(n)),
        h('div', { class: 'od-bars', role: 'cell', 'aria-label': `${pct(one(n)) || 'never'} with one die, ${pct(two(n)) || 'never'} with two dice` },
          h('div', { class: 'od-bar one' }, h('i', { style: `width:${one(n) * 600}%` }), h('em', null, pct(one(n)))),
          h('div', { class: 'od-bar two' }, h('i', { style: `width:${two(n) * 600}%` }), h('em', null, pct(two(n)))),
        ),
        h('span', { class: `od-you${own > 0 ? ' up' : own < 0 ? ' down' : ''}`, role: 'cell' }, me ? signed(own) : ''),
      );
      row.addEventListener('pointerenter', () => this.hoverOddsRow(n));
      row.addEventListener('focus', () => this.hoverOddsRow(n));
      row.addEventListener('click', () => this.hoverOddsRow(n));
      rows.push(row);
    }
    const avg = (x: number) => signed(Math.round(x * 10) / 10);
    const summary = (): HTMLElement[] => me ? [
      h('div', { class: 'od-sum' },
        h('span', { class: 'od-key one' }, '1 die'), h('b', null, `${avg(ev1)} a roll`),
        h('span', { class: 'od-key two' }, '2 dice'), h('b', null, canTwo ? `${avg(ev2)} a roll` : 'needs the Radio Tower'),
      ),
      h('p', { class: 'muted' }, ev2 > ev1 + 0.05 && canTwo ? 'Two dice pay you more on average right now.' : ev1 > ev2 + 0.05 ? 'One die pays you more on average right now.' : 'One die and two dice pay about the same right now.'),
      h('p', { class: 'muted small' }, 'Hover or tap a number to see what it does.'),
    ] : [h('p', { class: 'muted' }, 'Join a game to see your payouts.')];
    this.oddsDetail = (n) => {
      if (n === null || !me) return summary();
      const d = info.get(n)!;
      const chances = [one(n) ? `${pct(one(n))} with 1 die` : 'not on 1 die', two(n) ? `${pct(two(n))} with 2 dice` : 'not on 2 dice'].join(' · ');
      return [
        h('div', { class: 'od-title' }, h('b', null, `Roll ${n}`), h('span', { class: 'muted' }, chances)),
        h('div', { class: 'od-outcomes' },
          h('div', null, h('span', { class: 'muted' }, 'If you roll it'), h('b', { class: d.own > 0 ? 'up' : d.own < 0 ? 'down' : '' }, `${signed(d.own)} coins`)),
          h('div', null, h('span', { class: 'muted' }, 'If a rival rolls it'), h('b', { class: d.rival > 0 ? 'up' : d.rival < 0 ? 'down' : '' }, `${signed(d.rival)} for you`)),
        ),
        d.fires.length
          ? h('div', { class: 'od-fires' }, d.fires.map((f) => h('span', { class: `fire kind-${r.buildings[f.id]!.kind}${f.who === 'Your' ? ' mine' : ''}`, title: blurbOf(r, f.id) }, `${ICONS[r.buildings[f.id]!.icon].emoji} ${f.who} ${nameOf(f.id)}${f.n > 1 ? ` ×${f.n}` : ''}`)))
          : h('p', { class: 'muted small' }, 'Nobody owns anything that fires on this number yet.'),
      ];
    };
    this.oddsFoot = h('div', { class: 'od-detail', 'aria-live': 'polite' }, ...this.oddsDetail(this.hoverOdds));
    this.odds.replaceChildren(
      h('div', { class: 'od-head' },
        h('span', { class: 'od-legend' }, h('i', { class: 'od-key one' }), '1 die', h('i', { class: 'od-key two' }), '2 dice'),
        h('span', { class: 'muted' }, 'You get'),
      ),
      h('div', { class: 'od-table', role: 'table', 'aria-label': 'Chance of each roll and what it pays you' }, rows),
      this.oddsFoot,
    );
    for (const row of rows) toggle(row, 'hover', Number(row.dataset.n) === this.hoverOdds);
  }

  private hoverOdds: number | null = null;
  private oddsFoot: HTMLElement | null = null;
  private oddsDetail: (n: number | null) => HTMLElement[] = () => [];
  private hoverOddsRow(n: number | null) {
    if (this.hoverOdds === n) return;
    this.hoverOdds = n;
    for (const r of this.odds.querySelectorAll<HTMLElement>('.od-row')) toggle(r, 'hover', r.dataset.n === String(n));
    this.oddsFoot?.replaceChildren(...this.oddsDetail(n));
  }

  private renderMarket(v: ViewModel) {
    const s = v.state;
    const r = rules(s);
    this.buildGrid(r);
    const me = s.players.find((p) => p.id === v.me);
    const mineNow = !!me && s.players[s.current]?.id === me.id && !v.busy;
    const myBuild = mineNow && (s.phase.t === 'build' || s.phase.t === 'setup');
    const setup = s.phase.t === 'setup';
    if (this.market.classList.contains('open') !== this.marketOpen) {
      toggle(this.market, 'open', this.marketOpen);
      this.updateInsets();
    }
    toggle(this.marketBtn, 'on', this.marketOpen);
    toggle(this.root, 'market-open', this.marketOpen);
    toggle(this.marketCoins, 'hidden', !me);
    if (me) setText(this.marketCoins.lastChild as Element, me.coins);
    const decks = s.version === 'v2' ? ` · decks: ${s.decks.low.length} (1–6), ${s.decks.high.length} (7–12), ${s.decks.landmarks.length} landmarks` : '';
    setText(this.marketHint, (s.phase.t === 'over' ? 'Game over'
      : myBuild ? (setup ? 'Opening round: tap an establishment to build it' : 'Tap a card to build it')
      : me ? (setup ? 'Opening rounds: each player builds in turn' : 'You can build after you roll') : 'Spectating') + decks);
    for (const [f, btn] of this.filterBtns) {
      toggle(btn, 'on', f === this.filter);
      btn.setAttribute('aria-pressed', String(f === this.filter));
    }
    const lowOrHigh = (id: CardId) => (isLandmark(id) ? null : deckOf(r.buildings[id]!));
    let visible = 0;
    for (const [id, el] of this.cards) {
      const land = isLandmark(id);
      const owned = me ? (land ? (me.landmarks.includes(id) ? 1 : 0) : me.buildings[id]) : 0;
      // Version 2 shows only what's in the rows (and no landmarks until the opening rounds are over); landmarks you've built stay visible as a record.
      const onSale = (s.version === 'v1' || inMarket(s, id) || (land && owned > 0)) && !(setup && land);
      const f = this.filter;
      const affordable = !!me && !canBuild(s, me, id) && !(setup && land);
      const passes = f === 'all' || (f === 'landmarks' ? land : f === 'afford' ? affordable : lowOrHigh(id) === f);
      const shown = onSale && passes;
      toggle(el.root, 'hidden', !shown);
      if (shown) visible++;
      if (!shown) {
        el.root.dataset.state = 'absent';
        el.root.setAttribute('aria-disabled', 'true');
        continue;
      }
      const why = !me ? 'Spectating' : setup && land ? 'Only establishments in the opening rounds' : canBuild(s, me, id);
      const soldOut = !land && s.supply[id] <= 0;
      const built = land && owned > 0;
      const state = built ? 'built' : soldOut ? 'soldout' : why === 'Only one of each grand building' ? 'built' : setup && land ? 'idle' : why ? 'poor' : myBuild ? 'buy' : 'idle';
      if (el.root.dataset.state !== state) el.root.dataset.state = state;
      el.root.setAttribute('aria-disabled', String(state !== 'buy'));
      const price = me ? priceOf(s, me, id) : land ? r.landmarks[id]!.costs[0] : r.buildings[id]!.cost;
      setText(el.cost.lastChild as Element ?? el.cost, price);
      if (el.tiers.length) {
        const tier = me ? Math.min(me.landmarks.length, 2) : 0;
        el.tiers.forEach((t, i) => toggle(t, 'on', !built && i === tier));
      }
      setText(el.supply, land ? (built ? 'Built ✓' : 'Landmark') : soldOut ? 'Sold out' : `${s.supply[id]} left`);
      const reason = state === 'poor' && me && why === 'Not enough coins' ? `Need ${price - me.coins} more` : state === 'poor' && why ? (why.length > 22 ? 'Not yet' : why) : '';
      setText(el.owned, !land && owned ? `You own ${owned}` : reason);
      el.owned.title = state === 'poor' && why ? why : '';
    }
    toggle(this.emptyNote, 'hidden', visible > 0 || this.marketTab !== 'build');
    setText(this.emptyNote, this.filter === 'afford' ? (me ? `Nothing you can afford with ${me.coins} coins right now.` : 'Spectating.') : this.filter === 'landmarks' && setup ? 'Landmarks open after the opening rounds.' : 'Nothing here right now.');
  }

  // ---- effects -------------------------------------------------------------------------------

  /** A label that rises and fades above a point on the board, e.g. "+3 Bakery" over an island. */
  floatAt(at: { x: number; y: number } | null, amount: number, label: string) {
    if (!at) return;
    const f = h('div', { class: `float3d ${amount > 0 ? 'up' : 'down'}`, style: `left:${at.x}px;top:${at.y}px` },
      h('b', null, `${amount > 0 ? '+' : '−'}${Math.abs(amount)}`, h('i', { class: 'coin-dot' })),
      h('span', null, label),
    );
    this.root.append(f);
    f.addEventListener('animationend', () => f.remove());
  }

  coinPop(pid: PlayerId, delta: number) {
    const el = this.panels.get(pid);
    if (!el || !delta) return;
    const f = h('span', { class: `float ${delta > 0 ? 'up' : 'down'}` }, `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
    el.coinBox.append(f);
    f.addEventListener('animationend', () => f.remove());
    el.coinBox.classList.remove('tick');
    void el.coinBox.offsetWidth;
    el.coinBox.classList.add('tick');
  }

  rollBanner(dice: number[], who: string, reroll: boolean) {
    if (!dice.length) return this.readout.replaceChildren();
    const sum = dice.reduce((a, b) => a + b, 0);
    this.readout.replaceChildren(
      h('span', { class: 'who' }, `${who}${reroll ? ' rerolled' : ''}`),
      h('span', { class: 'faces' }, dice.map((d) => dieFace(d, 'big'))),
      ...(dice.length > 1 ? [h('b', { class: 'sum' }, `= ${sum}`)] : []),
    );
    this.readout.classList.remove('pop');
    void this.readout.offsetWidth;
    this.readout.classList.add('pop');
  }

  /** Shows a toast. With a `key`, a live toast with the same key is updated and kept up instead of stacking another. */
  toast(text: string, tone: ToastTone = 'info', key?: string) {
    const ms = tone === 'big' || tone === 'turn' ? 2600 : 2200;
    const live = key ? this.toasts.querySelector<HTMLElement>(`.toast[data-key="${key}"]:not(.out)`) : null;
    if (live) {
      live.textContent = text;
      restart(live, 'bump');
      clearTimeout(Number(live.dataset.timer));
      live.dataset.timer = String(this.toastTimer(live, ms));
      return;
    }
    const t = h('div', { class: `toast ${tone}`, ...(key ? { 'data-key': key } : {}) }, text);
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastElementChild!.remove();
    t.dataset.timer = String(this.toastTimer(t, ms));
  }

  private toastTimer(t: HTMLElement, ms: number) {
    return window.setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 220);
    }, ms);
  }

  log(text: string) {
    this.logEl.prepend(h('li', null, text));
    while (this.logEl.children.length > 30) this.logEl.lastElementChild!.remove();
  }

  shake(card: CardId | null) {
    this.shakeEl(card ? (this.cards.get(card)?.root ?? this.bar) : this.bar);
  }

  private shakeEl(el: HTMLElement) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  showTooltip(card: CardId, owner: string, count: number, x: number, y: number) {
    const t = this.tooltip;
    const st = this.v?.state;
    const r = st ? rules(st) : RULESETS.v2;
    const me = st?.players.find((p) => p.id === this.v?.me);
    const price = st && me ? priceOf(st, me, card) : isLandmark(card) ? r.landmarks[card]?.costs[0] ?? 0 : r.buildings[card]?.cost ?? 0;
    t.replaceChildren(cardFace(r, card, price), h('div', { class: 'tip-owner' }, isLandmark(card) ? `${owner} · ${count ? 'built' : 'not built yet'}` : `${owner} · owns ${count}`));
    t.classList.add('show');
    const w = 220, hgt = t.offsetHeight || 260;
    const px = Math.min(window.innerWidth - w - 8, Math.max(8, x + 16));
    const py = Math.min(window.innerHeight - hgt - 8, Math.max(8, y - hgt / 2));
    t.style.transform = `translate(${px}px, ${py}px)`;
  }

  hideTooltip() {
    this.tooltip.classList.remove('show');
  }

  showOver(v: ViewModel) {
    const s = v.state;
    if (s.phase.t !== 'over') return;
    const winner = s.phase.winner;
    const w = s.players.find((p) => p.id === winner);
    const isHost = v.me !== null && v.me === s.hostId;
    const ranked = [...s.players].sort((a, b) => score(b, winner) - score(a, winner));
    this.over.replaceChildren(h('div', { class: 'over-card panel' },
      h('div', { class: 'trophy' }, '🏆'),
      h('h2', null, winner === v.me ? 'You win!' : `${w?.name ?? 'Someone'} wins!`),
      h('p', { class: 'muted' }, w && w.landmarks.includes('rocket') ? 'The Launch Pad launched!' : `${rules(s).goal} landmarks built.`),
      h('ol', { class: 'standings' }, ranked.map((p) => h('li', { style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}` },
        h('i', { class: 'seat' }),
        h('span', { class: 'pname' }, p.id === v.me ? `${p.name} (you)` : p.name),
        h('span', { class: 'muted' }, `${p.landmarks.length}/${rules(s).goal}`),
        coin(p.coins),
      ))),
      h('div', { class: 'row' },
        isHost ? h('button', { class: 'btn primary', 'data-act': 'rematch', onclick: () => this.hnd.rematch() }, 'Rematch') : h('span', { class: 'muted' }, 'Waiting for the host to rematch…'),
        h('button', { class: 'btn', onclick: () => this.hnd.home() }, 'Home'),
      ),
    ));
    this.marketOpen = false;
    this.over.classList.add('show');
    this.render(v);
    this.updateInsets();
  }

  hideOver() {
    this.over.classList.remove('show');
    this.updateInsets();
  }

  /** Every press counts: one fires now, presses during the short cooldown queue the next, so mashing keeps a beat. */
  private pressNudge() {
    restart(this.btns.nudge, 'hit');
    if (performance.now() >= this.nudge.readyAt) this.fireNudge();
    else this.nudge.queued = true;
  }

  private fireNudge() {
    const n = this.nudge;
    n.queued = false;
    if (!n.target) return;
    this.hnd.nudge();
    const now = performance.now();
    n.combo = now - n.lastAt < NUDGE_STREAK_MS ? n.combo + 1 : 1;
    n.lastAt = now;
    n.readyAt = now + NUDGE_EVERY_MS;
    const btn = this.btns.nudge;
    btn.style.setProperty('--cool', `${NUDGE_EVERY_MS}ms`);
    restart(btn, 'cooling');
    sound.nudgeTap(n.combo - 1);
    toggle(this.nudgeCombo, 'hidden', n.combo < 2);
    setText(this.nudgeCombo, `×${n.combo}`);
    toggle(this.nudgeCombo, 'hot', n.combo >= 8);
    if (n.combo >= 2) restart(this.nudgeCombo, 'bump');
    this.sparks(btn, n.combo);
    clearTimeout(n.timer);
    clearTimeout(n.hideTimer);
    n.timer = window.setTimeout(() => this.nudgeReady(), NUDGE_EVERY_MS);
  }

  private nudgeReady() {
    const n = this.nudge;
    if (n.queued) return this.fireNudge();
    this.btns.nudge.classList.remove('cooling');
    n.hideTimer = window.setTimeout(() => toggle(this.nudgeCombo, 'hidden', true), NUDGE_STREAK_MS - NUDGE_EVERY_MS);
  }

  /** Bells and confetti dots that burst up out of an element; more and further as the streak grows. */
  private sparks(from: HTMLElement, count: number) {
    if (REDUCED) return;
    const r = from.getBoundingClientRect();
    const n = Math.min(4 + count, 14);
    for (let i = 0; i < n; i++) {
      const sp = i % 2 ? h('span', { class: 'spark dot' }) : h('span', { class: 'spark' }, bell());
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const dist = 50 + Math.random() * 45 + Math.min(count, 15) * 5;
      sp.style.cssText = `--x:${r.left + r.width / 2 - 9}px;--y:${r.top + r.height / 2 - 9}px;--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist}px;--rot:${(Math.random() - 0.5) * 120}deg;--c:${SPARK_COLORS[i % SPARK_COLORS.length]}`;
      sp.addEventListener('animationend', () => sp.remove(), { once: true });
      this.root.append(sp);
    }
  }

  /** A nudge landed on `pid`: their panel shakes and wears a bell bubble with the streak count. */
  nudgePanel(pid: PlayerId, count: number) {
    const el = this.panels.get(pid);
    if (!el) return;
    restart(el.root, 'nudged');
    el.root.querySelector('.nudge-bubble')?.remove();
    const b = h('span', { class: 'nudge-bubble', 'aria-hidden': 'true' }, bell(), count > 1 ? `×${count}` : '');
    el.root.append(b);
    setTimeout(() => b.remove(), 1600);
  }

  /** A bell over a point on the board, e.g. above the nudged player's island. */
  nudgeAt(at: { x: number; y: number } | null, count: number) {
    if (!at) return;
    const f = h('div', { class: 'nudge-float', style: `left:${at.x}px;top:${at.y}px;--k:${Math.min(1 + count * 0.06, 1.8)}` }, bell(), count > 1 ? h('b', null, `×${count}`) : null);
    this.root.append(f);
    f.addEventListener('animationend', () => f.remove(), { once: true });
  }

  /** We were nudged: the screen edge flashes gold, the bar shakes, the phone buzzes, the tab title rings. */
  nudgedMe(text: string, count: number) {
    this.toast(text, 'turn', 'nudge');
    restart(this.bar, 'shake');
    restart(this.root, 'ringing');
    navigator.vibrate?.(count > 1 ? 90 : [120, 60, 120]);
    if (document.hidden && !this.titleFlash) {
      const mark = '🔔 ';
      const strip = () => document.title.startsWith(mark) && (document.title = document.title.slice(mark.length));
      this.titleFlash = window.setInterval(() => strip() || (document.title = mark + document.title), 900);
      const stop = () => {
        if (document.hidden) return;
        clearInterval(this.titleFlash);
        this.titleFlash = 0;
        strip();
        document.removeEventListener('visibilitychange', stop);
      };
      document.addEventListener('visibilitychange', stop);
    }
  }

  setManualCamera(on: boolean) {
    toggle(this.recenterBtn, 'show', on);
  }

  private toggleMute() {
    sound.setMuted(!sound.muted);
    this.renderMute();
  }

  private renderMute() {
    this.muteBtn.textContent = sound.muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off');
    this.muteBtn.setAttribute('aria-pressed', String(sound.muted));
  }

  /** Tells the camera how much of the screen the panels cover so the action stays centred in what's left. */
  updateInsets() {
    const m = this.root.dataset.mode;
    const mobile = isMobile();
    if (m === 'home') return this.onInsets(mobile ? 0 : -Math.min(260, window.innerWidth * 0.18), mobile ? window.innerHeight * 0.18 : 0);
    if (m !== 'game') return this.onInsets(0, 0);
    const over = this.over.classList.contains('show');
    if (mobile) {
      if (over) return this.onInsets(0, window.innerHeight * 0.26);
      return this.onInsets(0, this.marketOpen ? Math.min(window.innerHeight * 0.66, 560) / 2 : -24);
    }
    if (over) return this.onInsets(110, 20);
    this.onInsets(this.marketOpen ? Math.round(this.marketW * 0.22) : -100, 20);
  }

  toggleMarket(on = !this.marketOpen) {
    this.marketOpen = on;
    if (!on) this.cardHover(null);
    if (this.v) this.render(this.v);
  }

  private cardHover(id: CardId | null) {
    if (this.hoverCard === id) return;
    this.hoverCard = id;
    this.hnd.preview(id);
    for (const [cid, el] of this.cards) toggle(el.root, 'hover', cid === id);
    if (this.v && this.v.state.phase.t !== 'lobby') this.renderBar(this.v);
  }

  private async copyInvite() {
    const url = `${location.origin}/#${this.v?.code ?? ''}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast('Invite link copied', 'good');
    } catch {
      this.toast(url, 'info');
    }
  }

  private key(e: KeyboardEvent) {
    const tgt = e.target as HTMLElement;
    if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA') return;
    const mode = this.root.dataset.mode;
    if (e.key === 'Escape') {
      this.hideTooltip();
      if (this.marketOpen) this.toggleMarket(false);
      this.hideOver();
      return;
    }
    if (mode !== 'game' || e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case ' ':
      case 'Enter':
        if (tgt.tagName === 'BUTTON' && e.key === 'Enter') return;
        e.preventDefault();
        if (!e.repeat) this.hnd.roll(e.shiftKey ? 1 : undefined);
        break;
      case 'k':
      case 'K':
        this.hnd.keep();
        break;
      case 'r':
      case 'R':
        this.hnd.reroll();
        break;
      case 'p':
      case 'P':
        if (this.v?.state.phase.t === 'choose') this.hnd.skip();
        else this.hnd.pass();
        break;
      case 'm':
      case 'M':
        this.toggleMarket();
        break;
      case 'o':
      case 'O':
        this.setTab(this.marketTab === 'odds' && this.marketOpen ? 'build' : 'odds');
        break;
      case 'n':
      case 'N':
        if (!this.btns.nudge.classList.contains('hidden')) this.pressNudge();
        break;
      case 'c':
      case 'C':
        this.hnd.recenter();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        e.preventDefault();
        const step = e.shiftKey ? 160 : 70;
        this.hnd.pan(e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0, e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0);
        break;
      }
      default: {
        const n = Number(e.key);
        const players = this.v?.state.players ?? [];
        if (n >= 1 && n <= players.length) this.hnd.viewIsland(players[n - 1].id);
      }
    }
  }
}

function score(p: Player, winner: PlayerId) {
  return (p.id === winner ? 1000 : 0) + p.landmarks.length * 100 + p.coins;
}

function hintFor(r: Ruleset, id: CardId): string {
  const rolls = rollsOf(r, id);
  if (!rolls.length) return `${nameOf(id)} · ${blurbOf(r, id)}`;
  const kind = kindOf(r, id);
  const when = kind === 'tide' ? 'anyone’s roll' : kind === 'tavern' ? 'a rival’s roll' : 'your roll';
  const icon = iconOf(r, id);
  return `${icon ? `${ICONS[icon].emoji} ` : ''}${nameOf(id)} fires on ${rolls.join(' or ')} · ${when} · ${blurbOf(r, id)}`;
}

