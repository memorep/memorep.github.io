import type { AppState, Chapter, Session, Study } from './types';

const emptyState = (): AppState => ({ studies: [], chapters: [], session: null, lastCompleted: null });

/**
 * Everything is kept in this browser's storage, separately for each Lichess account.
 * The repertoire itself always comes from Lichess; only progress is device-specific.
 */
export class LocalStore {
  private state: AppState = emptyState();
  private key: string;

  constructor(username: string) {
    this.key = `opening-trainer-v1:${username.toLowerCase()}`;
  }

  load(): AppState {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) this.state = { ...emptyState(), ...JSON.parse(raw) };
    } catch {
      /* corrupted storage: start empty */
    }
    return structuredClone(this.state);
  }
  private flush() {
    localStorage.setItem(this.key, JSON.stringify(this.state));
  }
  saveStudies(studies: Study[]) {
    this.state.studies = studies;
    this.flush();
  }
  saveChapters(chapters: Chapter[]) {
    this.state.chapters = chapters;
    this.flush();
  }
  saveSession(session: Session | null) {
    this.state.session = session;
    this.flush();
  }
  saveLastCompleted(time: number) {
    this.state.lastCompleted = time;
    this.flush();
  }
}
