import { BUILDINGS, LANDMARKS, isLandmark, type CardId, type Kind } from '../../shared/cards';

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

export const KIND_LABEL: Record<Kind | 'landmark', string> = {
  tide: 'Tide · anyone’s roll',
  shop: 'Shop · your roll',
  tavern: 'Tavern · rival’s roll',
  grand: 'Grand · your roll',
  landmark: 'Landmark',
};

export const kindOf = (id: CardId): Kind | 'landmark' => (isLandmark(id) ? 'landmark' : BUILDINGS[id].kind);
export const nameOf = (id: CardId) => (isLandmark(id) ? LANDMARKS[id].name : BUILDINGS[id].name);
export const blurbOf = (id: CardId) => (isLandmark(id) ? LANDMARKS[id].blurb : BUILDINGS[id].blurb);
export const rollsOf = (id: CardId): readonly number[] => (isLandmark(id) ? [] : BUILDINGS[id].rolls);

export const coin = (n: number | string, cls = '') => h('span', { class: `coin ${cls}` }, h('i'), String(n));

export const thumbs = new Map<CardId, string>();

/** Builds the shared card face used in the market and in tooltips. */
export function cardFace(id: CardId, cost: number): HTMLElement {
  const kind = kindOf(id);
  const img = h('div', { class: 'thumb' });
  const src = thumbs.get(id);
  if (src) img.style.backgroundImage = `url(${src})`;
  return h('div', { class: `face kind-${kind}` },
    h('div', { class: 'face-top' },
      h('span', { class: 'rolls' }, rollsOf(id).map((n) => dieFace(n))),
      coin(cost, 'cost'),
    ),
    img,
    h('div', { class: 'name' }, nameOf(id)),
    h('div', { class: 'kind' }, KIND_LABEL[kind]),
    h('div', { class: 'blurb' }, blurbOf(id)),
  );
}
