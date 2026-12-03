// Builds src/data/openings.json from the Lichess chess-openings dataset (CC0):
// https://github.com/lichess-org/chess-openings
// Map: position key (FEN without move counters) -> "ECO|Name".
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';

const files = ['a', 'b', 'c', 'd', 'e'];
const out = {};
let count = 0;

for (const f of files) {
  const lines = readFileSync(new URL(`./data/${f}.tsv`, import.meta.url), 'utf8').split('\n').slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split('\t');
    const pos = Chess.default();
    const tokens = pgn.split(/\s+/).filter(t => t && !/^\d+\.+$/.test(t));
    let ok = true;
    for (const san of tokens) {
      const move = parseSan(pos, san);
      if (!move) { ok = false; break; }
      pos.play(move);
    }
    if (!ok) { console.warn('skip', eco, name); continue; }
    out[makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ')] = `${eco}|${name}`;
    count++;
  }
}

mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(out));
console.log(`${count} openings written`);
