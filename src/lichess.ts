import { parsePgn, makePgn } from 'chessops/pgn';
import type { Chapter, Color, Study } from './types';
import { t } from './i18n';

const LICHESS = 'https://lichess.org';

export class LichessError extends Error {}
/** The token is no longer valid; the user has to log in again. */
export class AuthExpiredError extends LichessError {}

async function get(url: string, token: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  } catch {
    throw new LichessError(t.errUnreachable);
  }
  if (res.status === 401) throw new AuthExpiredError(t.errSessionExpired);
  if (res.status === 404 || res.status === 403) throw new LichessError(t.errNotFound);
  if (res.status === 429) throw new LichessError(t.errRateLimited);
  if (!res.ok) throw new LichessError(t.errLichess(res.status));
  return res;
}

export interface StudyMeta {
  id: string;
  name: string;
  updatedAt: number;
}

/** All studies of the user, private ones included (needs study:read). Newest first. */
export async function listStudies(username: string, token: string): Promise<StudyMeta[]> {
  const res = await get(`${LICHESS}/api/study/by/${encodeURIComponent(username)}`, token);
  const text = await res.text();
  return text
    .split('\n')
    .filter(l => l.trim())
    .map(l => JSON.parse(l) as StudyMeta)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Downloads every chapter of a study. */
export async function fetchStudy(studyId: string, token: string): Promise<{ study: Study; chapters: Chapter[] }> {
  const res = await get(`${LICHESS}/api/study/${studyId}.pgn?comments=true&variations=true&orientation=true&clocks=false`, token);
  const games = parsePgn(await res.text());
  if (!games.length) throw new LichessError(t.errNoChapters);

  let studyName = '';
  const chapters: Chapter[] = games.map((game, i) => {
    const h = game.headers;
    studyName = h.get('StudyName') || studyName;
    const chapterId = (h.get('ChapterURL') || '').match(/study\/[a-zA-Z0-9]{8}\/([a-zA-Z0-9]{8})/)?.[1] ?? `c${i}`;
    const orientation: Color = h.get('Orientation') === 'black' ? 'black' : 'white';
    return {
      key: `${studyId}_${chapterId}`,
      studyId,
      studyName: h.get('StudyName') || '',
      chapterName: h.get('ChapterName') || h.get('Event') || t.chapterN(i + 1),
      orientation,
      pgn: makePgn(game),
      order: i,
    };
  });

  return { study: { id: studyId, name: studyName || studyId, updatedAt: Date.now() }, chapters };
}
