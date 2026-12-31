import type { LevelRecord, SaveData } from './types';

const STORAGE_KEY = 'skyhook_save_v1';
const MUTE_KEY = 'skyhook_muted_v1';

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as SaveData;
  } catch {
    return {};
  }
}

export function saveLevelResult(
  levelId: number,
  time: number,
  stars: number
): { saveData: SaveData; isNewBest: boolean } {
  const data = loadSaveData();
  const existing: LevelRecord = data[levelId] ?? {
    completed: false,
    bestTime: null,
    bestStars: 0,
  };

  const isNewBest = existing.bestTime === null || time < existing.bestTime;
  data[levelId] = {
    completed: true,
    bestTime: isNewBest ? time : existing.bestTime,
    bestStars: Math.max(existing.bestStars, stars),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }

  return { saveData: data, isNewBest };
}

export function loadMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function computeMedal(
  time: number,
  goldTime: number,
  silverTime: number
): 'gold' | 'silver' | 'bronze' {
  if (time <= goldTime) return 'gold';
  if (time <= silverTime) return 'silver';
  return 'bronze';
}
