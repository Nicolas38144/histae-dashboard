import type { ForecastDraft } from './assumptions';
import { defaultForecastInputs, type ForecastField } from './model';

const forecastStorageKey = 'histae_forecast';

export type ForecastPreferences = {
  draft: ForecastDraft;
  appleProgram: boolean;
};

export const defaultForecastPreferences: ForecastPreferences = { draft: {}, appleProgram: true };

function numericDraft(value: unknown): ForecastDraft {
  const draft: ForecastDraft = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return draft;

  const stored = value as Record<string, unknown>;
  for (const field of Object.keys(defaultForecastInputs) as ForecastField[]) {
    const raw = stored[field];
    if (typeof raw !== 'string') continue;

    const text = raw.trim();
    if (/^-?\d*(?:[.,]\d*)?$/.test(text)) draft[field] = text;
  }
  return draft;
}

export function readForecastPreferences(): ForecastPreferences {
  try {
    const stored = localStorage.getItem(forecastStorageKey);
    const value: unknown = stored ? JSON.parse(stored) : null;
    if (!value || typeof value !== 'object') return defaultForecastPreferences;

    return {
      draft: 'draft' in value ? numericDraft(value.draft) : {},
      appleProgram: 'appleProgram' in value && typeof value.appleProgram === 'boolean'
        ? value.appleProgram : defaultForecastPreferences.appleProgram,
    };
  } catch {
    return defaultForecastPreferences;
  }
}

export function saveForecastPreferences({ draft, appleProgram }: ForecastPreferences) {
  const preferences = { draft: numericDraft(draft), appleProgram };
  try {
    if (Object.keys(preferences.draft).length === 0 && appleProgram === defaultForecastPreferences.appleProgram) {
      localStorage.removeItem(forecastStorageKey);
    } else {
      localStorage.setItem(forecastStorageKey, JSON.stringify(preferences));
    }
  } catch {
    // The forecast stays usable if the browser blocks storage.
  }
}
