import { parsePgn, parseComment, startingPosition, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeFen } from 'chessops/fen';
import { makeSquare, makeUci } from 'chessops/util';
import type { Position } from 'chessops/chess';
import type { Chapter, Line, Ply, Shape } from './types';

/** Stable short hash so that a line keeps its id across re-imports. */
function hash(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function readComments(comments: string[] | undefined): { text: string; shapes: Shape[] } {
  const texts: string[] = [];
  const shapes: Shape[] = [];
  for (const c of comments ?? []) {
    const parsed = parseComment(c);
    if (parsed.text.trim()) texts.push(parsed.text.trim());
    for (const s of parsed.shapes) {
      shapes.push({
        orig: makeSquare(s.from),
        dest: s.from === s.to ? undefined : makeSquare(s.to),
        brush: s.color,
      });
    }
  }
  return { text: texts.join(' '), shapes };
}

export function linesFromChapter(chapter: Chapter): Line[] {
  const game = parsePgn(chapter.pgn)[0];
  if (!game) return [];
  const start = startingPosition(game.headers);
  if (start.isErr) return [];
  const startPos = start.value;
  const startFen = makeFen(startPos.toSetup());
  const lines: Line[] = [];

  const walk = (node: Node<PgnNodeData>, pos: Position, plies: Ply[]) => {
    // Resolve every child move once, so siblings can be listed as alternatives.
    const kids = node.children
      .map(child => ({ child, move: parseSan(pos, child.data.san) }))
      .filter(k => k.move);

    if (!kids.length) {
      if (plies.length) {
        const last = plies[plies.length - 1];
        lines.push({
          id: hash(chapter.key + ':' + plies.map(p => p.uci).join(' ')),
          chapterKey: chapter.key,
          studyName: chapter.studyName,
          chapterName: chapter.chapterName,
          color: chapter.orientation,
          startFen,
          plies,
          endsWithOpponent: last.turn !== chapter.orientation,
        });
      }
      return;
    }

    const sans = kids.map(k => makeSan(pos, k.move!));
    kids.forEach(({ child, move }, i) => {
      const next = pos.clone();
      const san = sans[i];
      const fenBefore = makeFen(pos.toSetup());
      next.play(move!);
      const { text, shapes } = readComments(child.data.comments);
      walk(child, next, [
        ...plies,
        {
          san,
          uci: makeUci(move!),
          fenBefore,
          fen: makeFen(next.toSetup()),
          turn: pos.turn,
          comment: text,
          shapes,
          alts: sans.filter((_, j) => j !== i),
        },
      ]);
    });
  };

  walk(game.moves, startPos, []);
  return lines;
}

// ---- opening names ---------------------------------------------------------

let openings: Record<string, string> | null = null;

export async function loadOpenings(): Promise<void> {
  if (!openings) openings = (await import('./data/openings.json')).default as Record<string, string>;
}

const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Name of the deepest named position along the line (handles transpositions). */
export function nameLine(line: Line): void {
  if (!openings) return;
  for (let i = line.plies.length - 1; i >= 0; i--) {
    const hit = openings[posKey(line.plies[i].fen)];
    if (hit) {
      const [eco, name] = hit.split('|');
      line.eco = eco;
      line.name = name;
      return;
    }
  }
}

export function buildAllLines(chapters: Chapter[]): Line[] {
  const sorted = [...chapters].sort((a, b) =>
    a.studyId === b.studyId ? a.order - b.order : a.studyName.localeCompare(b.studyName),
  );
  const lines = sorted.flatMap(linesFromChapter);
  lines.forEach(nameLine);
  return lines;
}
