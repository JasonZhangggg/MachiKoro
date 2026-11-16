import { ICONS, cardName, isLandmark, type CardId, type Icon, type Kind, type Ruleset } from '../../shared/cards';

type Child = Node | string | number | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> | null = null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** Sets text only when it changed, so frequent refreshes don't touch layout. */
export function setText(el: Element, text: string | number) {
  const s = String(text);
  if (el.textContent !== s) el.textContent = s;
}

export function toggle(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

const PIP: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [2, 0], [2, 2], [1, 1]],
  6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
};

/** A small die face for 1–6, or a numbered chip for two-dice sums. */
export function dieFace(n: number, cls = ''): HTMLElement {
  if (n > 6) return h('span', { class: `chip-num ${cls}`, title: `Roll ${n}` }, n);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 30 30');
  svg.setAttribute('class', `die ${cls}`);
  const r = document.createElementNS(ns, 'rect');
  for (const [k, v] of Object.entries({ x: 1.5, y: 1.5, width: 27, height: 27, rx: 7 })) r.setAttribute(k, String(v));
  svg.append(r);
  for (const [cx, cy] of PIP[n]) {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', String(8 + cx * 7));
    c.setAttribute('cy', String(8 + cy * 7));
    c.setAttribute('r', '2.8');
    svg.append(c);
  }
  const wrap = h('span', { class: 'die-wrap', title: `Roll ${n}` });
  wrap.append(svg);
  return wrap;
}

/** When each colour of card fires. */
export const KIND_LABEL: Record<Kind | 'landmark', string> = {
  tide: 'anyone’s roll',
  shop: 'your roll',
  tavern: 'rivals’ rolls',
  grand: 'your roll',
  landmark: 'Landmark',
};

/** A small tag naming a card type, e.g. "☕ Restaurant". */
export const typeTag = (icon: Icon, cls = '') => h('span', { class: `type ${cls}`, 'data-icon': icon }, h('i', null, ICONS[icon].emoji), ICONS[icon].name);
export const iconOf = (r: Ruleset, id: CardId): Icon | null => (isLandmark(id) ? null : r.buildings[id]?.icon ?? null);

export const kindOf = (r: Ruleset, id: CardId): Kind | 'landmark' => (isLandmark(id) ? 'landmark' : r.buildings[id]?.kind ?? 'tide');
export const nameOf = (id: CardId) => cardName(id);
export const blurbOf = (r: Ruleset, id: CardId) => (isLandmark(id) ? r.landmarks[id]?.blurb : r.buildings[id]?.blurb) ?? '';
export const rollsOf = (r: Ruleset, id: CardId): readonly number[] => (isLandmark(id) ? [] : r.buildings[id]?.rolls ?? []);

/** What kind of landmark this is, in Version 2's terms: when it acts and for whom. */
export function landmarkLabel(r: Ruleset, id: CardId): string {
  const d = isLandmark(id) ? r.landmarks[id] : undefined;
  if (!d || r.version === 'v1') return 'Landmark';
  return `Landmark · ${d.timing === 'now' ? 'when built' : 'ongoing'}${d.scope === 'all' ? ' · everyone' : ''}`;
}

export const coin = (n: number | string, cls = '') => h('span', { class: `coin ${cls}` }, h('i'), String(n));

export const thumbs = new Map<CardId, string>();

/** Builds the shared card face used in the market and in tooltips. `cost` is the price shown in the corner. */
export function cardFace(r: Ruleset, id: CardId, cost: number): HTMLElement {
  const kind = kindOf(r, id);
  const img = h('div', { class: 'thumb' });
  const src = thumbs.get(id);
  if (src) img.style.backgroundImage = `url(${src})`;
  const tiers = isLandmark(id) && r.version === 'v2' ? r.landmarks[id]?.costs : undefined;
  const showTiers = tiers && new Set(tiers).size > 1;
  const icon = iconOf(r, id);
  const affects = isLandmark(id) ? r.landmarks[id]?.affects ?? [] : [];
  return h('div', { class: `face kind-${kind}` },
    h('div', { class: 'face-top' },
      h('span', { class: 'rolls' }, rollsOf(r, id).map((n) => dieFace(n))),
      coin(cost, 'cost'),
    ),
    img,
    h('div', { class: 'name' }, nameOf(id)),
    kind === 'landmark'
      ? h('div', { class: 'kind' }, landmarkLabel(r, id))
      : h('div', { class: 'kind' }, icon ? typeTag(icon) : null, h('span', { class: 'when' }, KIND_LABEL[kind])),
    h('div', { class: 'blurb' }, blurbOf(r, id)),
    affects.length ? h('div', { class: 'affects' }, h('span', null, 'Affects'), affects.map((a) => typeTag(a))) : null,
    showTiers ? h('div', { class: 'tiers', title: 'Price as your 1st, 2nd and 3rd landmark' }, tiers.map((c, i) => h('span', { 'data-tier': String(i) }, String(c)))) : null,
  );
}
