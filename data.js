// Övningslistan och utrustningen. Lägg till en rad här för att få en ny inbyggd övning.
// Ändra aldrig ett id som redan använts: gamla pass pekar på det.

export const GROUPS = [
  ['barbell', 'Skivstång'],
  ['kettlebell', 'Kettlebell'],
  ['bodyweight', 'Kroppsvikt'],
  ['run', 'Löpning'],
  ['time', 'Tid'],
];

export const BUILTIN = [
  { id: 'knaboj', name: 'Knäböj', type: 'barbell' },
  { id: 'marklyft', name: 'Marklyft', type: 'barbell' },
  { id: 'bankpress', name: 'Bänkpress', type: 'barbell' },
  { id: 'axelpress', name: 'Axelpress', type: 'barbell' },
  { id: 'skivstangsrodd', name: 'Skivstångsrodd', type: 'barbell' },
  { id: 'frontboj', name: 'Frontböj', type: 'barbell' },
  { id: 'rumanska-marklyft', name: 'Rumänska marklyft', type: 'barbell' },
  { id: 'hoftlyft', name: 'Höftlyft', type: 'barbell' },
  { id: 'kettlebellsving', name: 'Kettlebellsving', type: 'kettlebell' },
  { id: 'goblet-squat', name: 'Goblet squat', type: 'kettlebell' },
  { id: 'kettlebellrodd', name: 'Kettlebellrodd', type: 'kettlebell' },
  { id: 'kettlebellpress', name: 'Kettlebellpress', type: 'kettlebell' },
  { id: 'chins', name: 'Chins', type: 'bodyweight' },
  { id: 'armhavningar', name: 'Armhävningar', type: 'bodyweight' },
  { id: 'hangande-benlyft', name: 'Hängande benlyft', type: 'bodyweight' },
  { id: 'lopning', name: 'Löpning', type: 'run' },
  { id: 'hopprep', name: 'Hopprep', type: 'time' },
];

export const KETTLEBELLS = [4, 8, 12, 20];

// Används av viktskivekalkylatorn i version 2. Antal = totalt, alltså ett par av varje.
export const PLATES = [
  { kg: 20, count: 2 }, { kg: 15, count: 2 }, { kg: 10, count: 2 },
  { kg: 5, count: 2 }, { kg: 2.5, count: 2 }, { kg: 1.25, count: 2 },
];

export const DEFAULT_SETTINGS = { barKg: 20, stepKg: 2.5, remindDays: 14, lastBackup: null, theme: 'original' };

// Utseenden. Färger och typsnitt finns längst ner i app.css, bilderna i themes/.
export const THEMES = [['original', 'Original', '#131417'], ['retro', 'Retro 80', '#1b0f3b'], ['norrsken', 'Norrsken', '#07191f'], ['tavling', 'Tävling', '#eeeff1'], ['glas', 'Glas', '#0b1020']];
