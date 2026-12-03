import { locale } from './i18n';
type Child = Node | string | number | false | null | undefined;
type Attrs = Record<string, unknown> | null;

/** Tiny DOM builder: h('div', { class: 'x', onclick: fn }, 'text', child). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') (el as unknown as Record<string, unknown>)[k] = v;
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function formatDate(t: number): string {
  return new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

export function daysAgo(t: number): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(new Date()) - start(new Date(t))) / 86400000);
}

export function toast(msg: string, kind: 'info' | 'error' = 'info') {
  const el = h('div', { class: `toast ${kind}` }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('hide'), 3200);
  setTimeout(() => el.remove(), 3700);
}
