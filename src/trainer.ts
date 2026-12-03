import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Chess, normalizeMove } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci, parseSquare, makeUci } from 'chessops/util';
import { chessgroundDests } from 'chessops/compat';
import type { Color, Line, Ply, Shape } from './types';
import { t } from './i18n';
import { h } from './ui';

const posFromFen = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

/** [from, to] squares for arrows/highlights; castling shown as the king's two-square move. */
function uciSquares(fen: string, uci: string): [Key, Key] {
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const piece = posFromFen(fen).board.get(parseSquare(from)!);
  if (piece?.role === 'king' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) > 1) {
    const file = to.charCodeAt(0) > from.charCodeAt(0) ? 'g' : 'c';
    return [from as Key, (file + from[1]) as Key];
  }
  return [from as Key, to as Key];
}

const toDrawShapes = (shapes: Shape[]): DrawShape[] =>
  shapes.map(s => ({ orig: s.orig as Key, dest: s.dest as Key | undefined, brush: s.brush }));

/** Lichess analysis board for a position, seen from `color`. */
const lichessAnalysisUrl = (fen: string, color: Color) =>
  `https://lichess.org/analysis/standard/${fen.replace(/ /g, '_')}?color=${color}`;

/** Delay before the app plays the opponent's reply. Short, since premoves are possible. */
const REPLY_MS = 250;

/** A wrong move the user tried during this line. */
interface Mistake {
  plyIdx: number;
  san: string;
  uci: string;
  fenAfter: string;
}

export interface TrainerOptions {
  retryMistakes: boolean;
  onNext: (failed: boolean) => void;
}

/**
 * Plays one line: the app plays the opponent's moves, the user must find theirs.
 * Then shows the whole line for review.
 */
export class Trainer {
  private cg!: Api;
  private idx = 0; // next ply to play
  private failed = false;
  private shown = false; // "Show" pressed for the current move
  private timer = 0;
  private reviewIdx = 0;
  private reviewing = false;
  private mistakes: Mistake[] = [];
  private panel: HTMLElement;
  private keyHandler = (e: KeyboardEvent) => this.onKey(e);
  private destroyed = false;

  constructor(root: HTMLElement, private line: Line, private opts: TrainerOptions) {
    const boardEl = h('div', { class: 'board' });
    this.panel = h('div', { class: 'panel' });
    root.replaceChildren(h('div', { class: 'train' }, h('div', { class: 'board-wrap' }, boardEl), this.panel));
    this.cg = Chessground(boardEl, {
      fen: line.startFen,
      orientation: line.color,
      turnColor: posFromFen(line.startFen).turn,
      coordinates: true,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      // Lets the user pick up a piece while the opponent's reply is pending.
      premovable: { enabled: true, showDests: true, castle: true },
      draggable: { enabled: true, showGhost: true },
      movable: { free: false, color: line.color, showDests: true, events: { after: (o, d) => this.onUserMove(o, d) } },
      drawable: { enabled: true, visible: true },
    });
    document.addEventListener('keydown', this.keyHandler);
    this.renderPlayPanel();
    this.timer = window.setTimeout(() => this.step(), 400);
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    document.removeEventListener('keydown', this.keyHandler);
    this.cg.destroy();
  }

  // ---- play mode -----------------------------------------------------------

  private get ply(): Ply | undefined {
    return this.line.plies[this.idx];
  }

  private currentFen() {
    return this.idx === 0 ? this.line.startFen : this.line.plies[this.idx - 1].fen;
  }

  /** Puts the current position on the board. The user's pieces stay movable (as premoves when it isn't their turn). */
  private syncBoard() {
    const fen = this.currentFen();
    const pos = posFromFen(fen);
    const last = this.idx > 0 ? this.line.plies[this.idx - 1] : undefined;
    const userTurn = pos.turn === this.line.color;
    this.cg.setAutoShapes([]);
    this.cg.set({
      fen,
      turnColor: pos.turn,
      check: pos.isCheck(),
      lastMove: last ? uciSquares(last.fenBefore, last.uci) : undefined,
      movable: { color: this.line.color, dests: userTurn ? chessgroundDests(pos) : new Map() },
    });
  }

  private step() {
    if (this.destroyed || this.reviewing) return;
    const ply = this.ply;
    if (!ply) return this.finish();
    if (ply.turn === this.line.color) {
      this.shown = false;
      this.setMessage(null);
      this.syncBoard();
      this.renderPlayPanel();
      this.cg.playPremove(); // a premove made during the opponent's turn
      return;
    }
    // opponent's move
    this.idx++;
    this.syncBoard();
    this.timer = window.setTimeout(() => this.step(), this.ply ? 60 : 500);
  }

  private onUserMove(orig: Key, dest: Key) {
    const ply = this.ply;
    if (!ply || this.reviewing || ply.turn !== this.line.color) return this.syncBoard();
    const pos = posFromFen(this.currentFen());
    let move = parseUci(orig + dest)!;
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) move = { ...move, promotion: 'queen' } as typeof move;
    move = normalizeMove(pos, move);
    if (!pos.isLegal(move)) return this.syncBoard();
    const san = makeSan(pos, move);

    if (san === ply.san) {
      this.idx++;
      this.setMessage(null);
      this.syncBoard();
      this.renderPlayPanel();
      this.timer = window.setTimeout(() => this.step(), this.ply ? REPLY_MS : 400);
      return;
    }

    // Take the move back.
    this.timer = window.setTimeout(() => this.syncBoard(), 200);
    if (ply.alts.includes(san)) {
      this.setMessage('alt', t.altMove(san));
    } else {
      this.failed = true;
      if (!this.mistakes.some(m => m.plyIdx === this.idx && m.san === san)) {
        const after = pos.clone();
        after.play(move);
        this.mistakes.push({ plyIdx: this.idx, san, uci: makeUci(move), fenAfter: makeFen(after.toSetup()) });
      }
      this.setMessage('error', t.wrong(san));
      this.renderErrorButtons();
    }
  }

  private reveal() {
    const ply = this.ply;
    if (!ply || this.shown) return;
    this.shown = true;
    this.failed = true;
    const [from, to] = uciSquares(ply.fenBefore, ply.uci);
    this.cg.set({ movable: { dests: new Map() } });
    this.cg.setAutoShapes([{ orig: from, dest: to, brush: 'green' }]);
    this.setMessage('info', t.correctMove(ply.san));
    this.timer = window.setTimeout(() => {
      this.idx++;
      this.syncBoard();
      this.timer = window.setTimeout(() => this.step(), this.ply ? REPLY_MS : 400);
    }, 1000);
  }

  private msgEl = h('div', { class: 'msg' });
  private btnSlot = h('div', { class: 'show-slot' });

  private renderPlayPanel() {
    this.panel.replaceChildren(
      h('div', { class: 'play-info' },
        h('div', { class: `side-badge ${this.line.color}` }, this.line.color === 'white' ? t.playingWhite : t.playingBlack),
        h('p', { class: 'hint' }, t.playHint),
        this.msgEl,
        this.btnSlot,
      ),
    );
  }

  private renderErrorButtons() {
    const m = this.mistakes[this.mistakes.length - 1];
    this.btnSlot.replaceChildren(
      h('button', { class: 'btn secondary', onclick: () => this.reveal() }, t.show),
      h('a', { class: 'btn secondary', href: lichessAnalysisUrl(m.fenAfter, this.line.color), target: '_blank', rel: 'noopener' }, t.analyseOnLichess),
    );
  }

  private setMessage(kind: 'error' | 'alt' | 'info' | null, text = '') {
    this.msgEl.className = `msg ${kind ?? ''}`;
    this.msgEl.textContent = text;
    if (kind === null || kind === 'info') this.btnSlot.replaceChildren();
  }

  // ---- review mode ---------------------------------------------------------

  private finish() {
    this.reviewing = true;
    this.cg.cancelPremove();
    this.cg.set({ movable: { color: undefined, dests: new Map() }, premovable: { enabled: false } });
    this.reviewIdx = this.line.plies.length;
    this.renderReview();
  }

  private moveList!: HTMLElement;
  private commentEl!: HTMLElement;
  private analyseLink!: HTMLAnchorElement;

  private moveLabel(plyIdx: number): string {
    const startNo = posFromFen(this.line.startFen).fullmoves;
    const half = plyIdx + (this.line.startFen.split(' ')[1] === 'w' ? 0 : 1);
    const no = startNo + Math.floor(half / 2);
    return half % 2 === 0 ? `${no}.` : `${no}...`;
  }

  private renderReview() {
    const l = this.line;
    this.moveList = h('div', { class: 'moves' });
    this.commentEl = h('div', { class: 'comment' });
    let moveNo = posFromFen(l.startFen).fullmoves;
    l.plies.forEach((p, i) => {
      if (p.turn === 'white') this.moveList.append(h('span', { class: 'no' }, `${moveNo}.`));
      else if (i === 0) this.moveList.append(h('span', { class: 'no' }, `${moveNo}...`));
      if (p.turn === 'black') moveNo++;
      this.moveList.append(h('button', { class: `mv ${p.turn === l.color ? 'mine' : ''}`, 'data-i': i + 1, onclick: () => this.goto(i + 1) }, p.san));
    });

    const status = !this.failed
      ? h('div', { class: 'status good' }, t.statusGood)
      : h('div', { class: 'status bad' }, this.opts.retryMistakes ? t.statusRetry : t.statusBad);

    // One row per move where mistakes were made: "11. Bf4, Re1, Ng5 → correct: Nc3".
    const byPly = new Map<number, Mistake[]>();
    for (const m of this.mistakes) byPly.set(m.plyIdx, [...(byPly.get(m.plyIdx) ?? []), m]);
    this.mistakeRows = new Map();
    const mistakes = byPly.size > 0 && h('div', { class: 'mistakes' },
      h('div', { class: 'muted small' }, t.mistakesTitle),
      h('div', { class: 'mistake-list' },
        [...byPly.entries()].sort((a, b) => a[0] - b[0]).map(([plyIdx, ms]) => {
          const row = h('button', { class: 'mistake', onclick: () => this.showMistakes(plyIdx) },
            h('span', { class: 'bad-move' }, `${this.moveLabel(plyIdx)} ${ms.map(m => m.san).join(', ')}`),
            h('span', { class: 'muted' }, t.correctIs(l.plies[plyIdx].san)),
          );
          this.mistakeRows.set(plyIdx, row);
          return row;
        })),
    );

    this.analyseLink = h('a', { class: 'btn secondary analyse-btn', target: '_blank', rel: 'noopener' }, t.analysePosition);

    this.panel.replaceChildren(
      h('div', { class: 'review' },
        h('div', { class: 'eco' }, l.eco ?? ''),
        h('h2', { class: 'line-name' }, l.name ?? l.chapterName),
        h('div', { class: 'crumb' }, `${l.studyName} › ${l.chapterName}`),
        status,
        l.endsWithOpponent && h('div', { class: 'status warn' }, t.noAnswer),
        mistakes,
        this.moveList,
        this.commentEl,
        h('div', { class: 'nav' },
          h('button', { class: 'btn icon', title: t.first, onclick: () => this.goto(0) }, '⏮'),
          h('button', { class: 'btn icon', title: t.prev, onclick: () => this.goto(this.reviewIdx - 1) }, '◀'),
          h('button', { class: 'btn icon', title: t.fwd, onclick: () => this.goto(this.reviewIdx + 1) }, '▶'),
          h('button', { class: 'btn icon', title: t.last, onclick: () => this.goto(l.plies.length) }, '⏭'),
        ),
        this.analyseLink,
        h('button', { class: 'btn primary next', onclick: () => this.next() }, t.next),
      ),
    );
    this.goto(this.reviewIdx);
  }

  /** Board at the position where the mistakes were made: wrong moves in red, the right one in green. */
  private showMistakes(plyIdx: number) {
    const ply = this.line.plies[plyIdx];
    this.goto(plyIdx);
    this.cg.setAutoShapes([
      ...this.mistakes.filter(m => m.plyIdx === plyIdx).map(m => {
        const [orig, dest] = uciSquares(ply.fenBefore, m.uci);
        return { orig, dest, brush: 'red' };
      }),
      { orig: uciSquares(ply.fenBefore, ply.uci)[0], dest: uciSquares(ply.fenBefore, ply.uci)[1], brush: 'green' },
    ]);
    this.mistakeRows.get(plyIdx)?.classList.add('active');
  }

  private mistakeRows = new Map<number, HTMLElement>();

  private goto(i: number) {
    const n = this.line.plies.length;
    i = Math.max(0, Math.min(n, i));
    this.reviewIdx = i;
    this.mistakeRows.forEach(r => r.classList.remove('active'));
    const ply = i > 0 ? this.line.plies[i - 1] : undefined;
    const fen = ply ? ply.fen : this.line.startFen;
    const pos = posFromFen(fen);
    this.cg.set({
      fen,
      turnColor: pos.turn,
      check: pos.isCheck(),
      lastMove: ply ? uciSquares(ply.fenBefore, ply.uci) : undefined,
    });
    this.cg.setAutoShapes(ply ? toDrawShapes(ply.shapes) : []);
    this.moveList.querySelectorAll('.mv').forEach(b => b.classList.toggle('active', Number((b as HTMLElement).dataset.i) === i));
    this.moveList.querySelector('.mv.active')?.scrollIntoView({ block: 'nearest' });
    this.commentEl.textContent = ply?.comment ?? '';
    this.commentEl.hidden = !ply?.comment;
    this.analyseLink.href = lichessAnalysisUrl(fen, this.line.color);
  }

  private next() {
    if (this.destroyed) return;
    this.opts.onNext(this.failed);
  }

  private onKey(e: KeyboardEvent) {
    if (!this.reviewing) return;
    if (e.key === 'ArrowLeft') this.goto(this.reviewIdx - 1);
    else if (e.key === 'ArrowRight') this.goto(this.reviewIdx + 1);
    else if (e.key === 'Enter') { e.preventDefault(); this.next(); }
  }
}
