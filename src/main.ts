import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';

import type { AppState, Line } from './types';
import { LocalStore } from './store';
import { currentAuth, handleCallback, login, logout, type LichessAuth } from './auth';
import { fetchStudy, listStudies, LichessError, AuthExpiredError } from './lichess';
import { buildAllLines, loadOpenings } from './repertoire';
import { newSession, reconcile, advance, currentLineId } from './session';
import { Trainer } from './trainer';
import { getSettings, saveSettings } from './settings';
import { FEEDBACK_LICHESS_USER } from './config';
import { t, current, languages, setLang } from './i18n';
import { h, formatDate, daysAgo, toast } from './ui';

const app = document.getElementById('app')!;
document.title = t.appName;

const errorText = (e: unknown) => (e instanceof LichessError ? e.message : t.errGeneric(e instanceof Error ? e.message : String(e)));

/** A header button that opens a small menu below it; closes on outside click or Escape. */
function dropdown(toggleClass: string, toggleContent: (Node | string)[], toggleTitle: string, items: Node[]) {
  const menu = h('div', { class: 'menu', hidden: true, role: 'menu' }, items);
  const toggle = h('button', { class: `btn link dd-toggle ${toggleClass}`, title: toggleTitle, 'aria-haspopup': 'true', 'aria-expanded': 'false' }, toggleContent);
  const wrap = h('div', { class: 'dropdown' }, toggle, menu);
  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => { document.addEventListener('click', onOutside); document.addEventListener('keydown', onKey); });
    else { document.removeEventListener('click', onOutside); document.removeEventListener('keydown', onKey); }
  };
  const onOutside = (e: Event) => { if (!wrap.contains(e.target as Node)) setOpen(false); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
  toggle.onclick = () => setOpen(Boolean(menu.hidden));
  return wrap;
}

const flagImg = (src: string, alt = '') => h('img', { class: 'flag', src, alt, width: 22, height: 16 });

/** Language picker with flags; changing the language reloads the page (progress is kept). */
function langDropdown() {
  return dropdown('lang-btn', [flagImg(current.flag, current.name), h('span', { class: 'caret' }, '▾')], t.language,
    languages.map(l => h('button', {
      class: `menu-item lang-item ${l.code === current.code ? 'active' : ''}`,
      role: 'menuitem',
      onclick: () => { if (l.code !== current.code) { setLang(l.code); location.reload(); } },
    }, flagImg(l.flag), h('span', null, l.name), l.code === current.code && h('span', { class: 'check' }, '✓'))));
}

/** Top bar shared by every screen. */
function topBar(left: (() => void) | { back: () => void } | null, middle: Node | null, ...right: Node[]) {
  const leftEl = left && typeof left === 'object'
    ? h('button', { class: 'btn secondary back-btn', onclick: () => left.back() }, `‹ ${t.menu}`)
    : h('button', { class: 'brand', onclick: () => left?.() }, `♞ ${t.appName}`);
  return h('header', null,
    leftEl,
    middle ?? h('div', { class: 'spacer' }),
    h('div', { class: 'header-right' }, right),
  );
}

class App {
  private state!: AppState;
  private lines: Line[] = [];
  private byId = new Map<string, Line>();
  private trainer: Trainer | null = null;
  private busy = false;
  private store: LocalStore;

  constructor(private auth: LichessAuth) {
    this.store = new LocalStore(auth.username);
  }

  async start() {
    app.replaceChildren(h('div', { class: 'loading' }, t.loading));
    await loadOpenings();
    this.state = this.store.load();
    this.rebuildLines();
    if (this.state.studies.length === 0) this.picker();
    else this.home();
  }

  private rebuildLines() {
    this.lines = buildAllLines(this.state.chapters);
    this.byId = new Map(this.lines.map(l => [l.id, l]));
    if (this.state.session) {
      const s = reconcile(this.state.session, this.lines);
      this.state.session = s.index < s.queue.length ? s : null;
      this.store.saveSession(this.state.session);
    }
  }

  private closeTrainer() {
    this.trainer?.destroy();
    this.trainer = null;
  }

  // ---- header & menu -----------------------------------------------------------

  private header(progress?: HTMLElement) {
    const userMenu = dropdown('user-btn', [h('span', { class: 'user-name' }, this.auth.username), h('span', { class: 'caret' }, '▾')], this.auth.username, [
      h('a', { class: 'menu-item', role: 'menuitem', href: `https://lichess.org/inbox/${FEEDBACK_LICHESS_USER}`, target: '_blank', rel: 'noopener' },
        h('div', null, `💬 ${t.feedback}`),
        h('div', { class: 'muted small' }, t.feedbackHint)),
      h('button', { class: 'menu-item', role: 'menuitem', onclick: () => this.confirmLogout() }, `⎋ ${t.logout}`),
    ]);
    return topBar(progress ? { back: () => this.home() } : () => this.home(), progress ?? null, langDropdown(), userMenu);
  }

  private progressBar(s: NonNullable<AppState['session']>) {
    const total = s.queue.length;
    const pct = Math.round((s.index / total) * 100);
    const label = s.phase === 'retry' ? t.retryRound(s.index, total) : t.progress(s.index, total, pct);
    return h('div', { class: `progress ${s.phase}` },
      h('div', { class: 'bar' }, h('div', { class: 'fill', style: `width:${pct}%` })),
      h('div', { class: 'label' }, label),
    );
  }

  // ---- home ----------------------------------------------------------------

  private home() {
    this.closeTrainer();
    const { session, lastCompleted, studies } = this.state;
    const white = this.lines.filter(l => l.color === 'white').length;
    const black = this.lines.length - white;

    let lastText = t.neverCompleted;
    let lastClass = 'never';
    if (lastCompleted) {
      const d = daysAgo(lastCompleted);
      const rel = d === 0 ? t.today : d === 1 ? t.yesterday : t.daysAgo(d);
      lastText = t.lastCompleted(formatDate(lastCompleted), rel);
      lastClass = d <= 1 ? 'fresh' : d <= 4 ? 'ok' : 'stale';
      if (d > 4) lastText += ' 😬';
    }

    const retry = h('input', { type: 'checkbox', checked: getSettings().retryMistakes });
    retry.onchange = () => saveSettings({ retryMistakes: retry.checked });

    const studyCard = h('section', { class: 'card' },
      h('h2', null, t.training),
      h('div', { class: `last ${lastClass}` }, lastText),
      this.lines.length === 0
        ? h('p', { class: 'muted' }, t.pickToStart)
        : h('div', null,
            session && this.progressBar(session),
            session
              ? h('div', { class: 'row' },
                  h('button', { class: 'btn primary', onclick: () => this.train() }, t.continue),
                  h('button', { class: 'btn secondary', onclick: () => this.confirmRestart() }, t.restart))
              : h('div', { class: 'row' },
                  h('button', { class: 'btn primary big', onclick: () => this.startNew() }, t.startN(this.lines.length))),
            h('label', { class: 'toggle' }, retry, h('span', null, t.retryOption)),
          ),
    );

    const studyList = h('ul', { class: 'studies' },
      studies.map(s => {
        const chs = this.state.chapters.filter(c => c.studyId === s.id).sort((a, b) => a.order - b.order);
        const keys = new Set(chs.map(c => c.key));
        const n = this.lines.filter(l => keys.has(l.chapterKey)).length;
        return h('li', null,
          h('div', { class: 'study-main' },
            h('a', { href: `https://lichess.org/study/${s.id}`, target: '_blank', rel: 'noopener' }, s.name),
            h('div', { class: 'muted small' }, t.studyMeta(chs.length, n, formatDate(s.updatedAt))),
            h('div', { class: 'chapters small' }, chs.map(c => h('span', { class: `chip ${c.orientation}` }, c.chapterName))),
          ),
        );
      }),
    );

    const repCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h2', null, t.repertoire),
        h('div', { class: 'row tight' },
          studies.length > 0 && h('button', { class: 'btn secondary', onclick: () => this.refreshAll() }, t.refresh),
          h('button', { class: 'btn secondary', onclick: () => this.picker() }, t.pickStudies),
        ),
      ),
      h('p', { class: 'muted small' }, t.stats(this.lines.length, white, black)),
      studyList,
    );

    app.replaceChildren(this.header(), h('main', { class: 'home' }, studyCard, repCard));
  }

  // ---- repertoire management --------------------------------------------------

  private async picker() {
    this.closeTrainer();
    const main = h('main', { class: 'home' }, h('section', { class: 'card' }, h('p', { class: 'muted' }, t.loadingStudies)));
    app.replaceChildren(this.header(), main);
    let all;
    try {
      all = await listStudies(this.auth.username, this.auth.token);
    } catch (e) {
      return this.handleError(e);
    }
    const selected = new Set(this.state.studies.map(s => s.id));
    const boxes = all.map(st => {
      const cb = h('input', { type: 'checkbox', value: st.id, checked: selected.has(st.id) });
      return {
        id: st.id,
        cb,
        row: h('label', { class: 'pick' }, cb,
          h('span', { class: 'pick-name' }, st.name),
          h('span', { class: 'muted small' }, formatDate(st.updatedAt))),
      };
    });
    main.replaceChildren(h('section', { class: 'card' },
      h('h2', null, t.pickTitle),
      h('p', { class: 'muted small' }, t.pickNote),
      all.length === 0 ? h('p', null, t.noStudies) : h('div', { class: 'pick-list' }, boxes.map(b => b.row)),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => this.applySelection(boxes.filter(b => b.cb.checked).map(b => b.id)) }, t.save),
        this.state.studies.length > 0 && h('button', { class: 'btn secondary', onclick: () => this.home() }, t.cancel),
      ),
    ));
  }

  private async applySelection(ids: string[]) {
    const keep = new Set(ids);
    const known = new Set(this.state.studies.map(s => s.id));
    this.state.studies = this.state.studies.filter(s => keep.has(s.id));
    this.state.chapters = this.state.chapters.filter(c => keep.has(c.studyId));
    await this.importStudies(ids.filter(id => !known.has(id)));
  }

  private async refreshAll() {
    await this.importStudies(this.state.studies.map(s => s.id));
  }

  private async importStudies(ids: string[]) {
    if (this.busy) return;
    this.busy = true;
    if (ids.length) toast(t.fetching);
    let ok = 0;
    try {
      for (const id of ids) {
        try {
          const { study, chapters } = await fetchStudy(id, this.auth.token);
          this.state.chapters = [...this.state.chapters.filter(c => c.studyId !== id), ...chapters];
          const i = this.state.studies.findIndex(s => s.id === id);
          if (i >= 0) this.state.studies[i] = study;
          else this.state.studies.push(study);
          ok++;
        } catch (e) {
          if (e instanceof AuthExpiredError) throw e;
          toast(errorText(e), 'error');
        }
      }
    } catch (e) {
      this.busy = false;
      return this.handleError(e);
    }
    this.store.saveStudies(this.state.studies);
    this.store.saveChapters(this.state.chapters);
    this.rebuildLines();
    this.busy = false;
    if (ok) toast(t.updated(ok, this.lines.length));
    this.home();
  }

  private handleError(e: unknown) {
    toast(errorText(e), 'error');
    if (e instanceof AuthExpiredError) return this.logout();
    this.home();
  }

  private confirmLogout() {
    if (confirm(t.confirmLogout(this.auth.username))) this.logout();
  }

  private async logout() {
    this.closeTrainer();
    await logout();
    loginScreen();
  }

  // ---- training --------------------------------------------------------------

  private startNew() {
    this.state.session = newSession(this.lines);
    this.store.saveSession(this.state.session);
    this.train();
  }

  private confirmRestart() {
    if (confirm(t.confirmRestart)) this.startNew();
  }

  private train(): void {
    const s = this.state.session;
    if (!s) return this.home();
    const retry = getSettings().retryMistakes;
    const id = currentLineId(s);
    const line = id ? this.byId.get(id) : undefined;
    if (!line) {
      // Line disappeared (e.g. study changed): skip it.
      this.state.session = advance(s, false, retry);
      this.store.saveSession(this.state.session);
      return this.state.session ? this.train() : this.complete();
    }
    this.closeTrainer();
    const root = h('main', { class: 'train-root' });
    app.replaceChildren(this.header(this.progressBar(s)), root);
    this.trainer = new Trainer(root, line, {
      retryMistakes: retry,
      onNext: failed => {
        this.state.session = advance(s, failed, getSettings().retryMistakes);
        this.store.saveSession(this.state.session);
        if (this.state.session) this.train();
        else this.complete();
      },
    });
  }

  private complete() {
    this.closeTrainer();
    const now = Date.now();
    this.state.lastCompleted = now;
    this.state.session = null;
    this.store.saveLastCompleted(now);
    this.store.saveSession(null);
    app.replaceChildren(this.header(), h('main', { class: 'home' },
      h('section', { class: 'card done' },
        h('div', { class: 'trophy' }, '🏆'),
        h('h2', null, t.doneTitle),
        h('p', null, t.doneText(this.lines.length, formatDate(now))),
        h('button', { class: 'btn primary', onclick: () => this.home() }, t.home),
      )));
  }
}

// ---- boot ----------------------------------------------------------------------

function loginScreen() {
  app.replaceChildren(
    topBar(null, null, langDropdown()),
    h('main', { class: 'login' },
      h('section', { class: 'card' },
        h('h1', null, `♞ ${t.appName}`),
        h('p', { class: 'muted' }, t.loginIntro),
        h('button', { class: 'btn primary big', onclick: () => login() }, t.loginBtn),
        h('p', { class: 'muted small' }, t.loginNote),
      )));
}

async function boot() {
  let auth = currentAuth();
  try {
    auth = (await handleCallback()) ?? auth;
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
  if (auth) new App(auth).start();
  else loginScreen();
}

boot();
