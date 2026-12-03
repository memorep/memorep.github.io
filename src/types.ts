export type Color = 'white' | 'black';

/** A Lichess study the user follows. */
export interface Study {
  id: string;
  name: string;
  updatedAt: number;
}

/** One chapter of a study, stored as PGN. */
export interface Chapter {
  key: string; // `${studyId}_${chapterId}`
  studyId: string;
  studyName: string;
  chapterName: string;
  orientation: Color;
  pgn: string;
  order: number;
}

export interface Shape {
  orig: string;
  dest?: string;
  brush: string;
}

export interface Ply {
  san: string;
  uci: string;
  fenBefore: string;
  fen: string;
  turn: Color; // side that plays this move
  comment: string;
  shapes: Shape[];
  /** Other repertoire moves (SAN) from the same position. */
  alts: string[];
}

/** One root-to-leaf branch of a chapter. */
export interface Line {
  id: string;
  chapterKey: string;
  studyName: string;
  chapterName: string;
  color: Color;
  startFen: string;
  plies: Ply[];
  endsWithOpponent: boolean;
  eco?: string;
  name?: string;
}

export interface Session {
  phase: 'main' | 'retry';
  queue: string[];
  index: number;
  failed: string[];
  mainTotal: number;
  startedAt: number;
}

export interface AppState {
  studies: Study[];
  chapters: Chapter[];
  session: Session | null;
  lastCompleted: number | null;
}
