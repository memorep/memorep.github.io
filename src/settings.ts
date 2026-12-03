const KEY = 'opening-trainer-settings';

export interface Settings {
  /** Ask the lines with mistakes once more at the end of a session. */
  retryMistakes: boolean;
}

const defaults: Settings = { retryMistakes: true };

export function getSettings(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...defaults };
  }
}

export function saveSettings(patch: Partial<Settings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), ...patch }));
}
