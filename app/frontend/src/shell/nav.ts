// The menu of the beheer app. A screen of a later phase is shown with "volgt" and opens a placeholder.
export type ScreenKey = 'overview' | 'connections' | 'sources' | 'tables' | 'runs' | 'queue' | 'environments' | 'logbook';

export type NavItem = { key: ScreenKey; label: string; tooltip: string; phase: 1 | 2 | 3 };

export const NAV: NavItem[] = [
  { key: 'overview', label: 'Overzicht', tooltip: 'Hoe staat het framework ervoor: fouten, wachtrij en de laatste runs.', phase: 1 },
  { key: 'connections', label: 'Connecties', tooltip: 'De Fabric-connecties die het FMD gebruikt om bronnen te lezen.', phase: 3 },
  { key: 'sources', label: 'Bronnen', tooltip: 'Databases en systemen achter een connectie (data source).', phase: 2 },
  { key: 'tables', label: 'Tabellen', tooltip: 'Alle geregistreerde tabellen (entities) met hun status per laag.', phase: 1 },
  { key: 'runs', label: 'Laden & runs', tooltip: 'De pipeline-runs: wanneer, hoe lang, hoeveel rijen en wat er misging.', phase: 1 },
  { key: 'queue', label: 'Wachtrij & watermarks', tooltip: 'Bestanden die nog verwerkt moeten worden, en waar een incrementele load verdergaat (watermark).', phase: 2 },
  { key: 'environments', label: 'Omgevingen', tooltip: 'D, T, A en P vergelijken en de registratie overzetten.', phase: 3 },
  { key: 'logbook', label: 'Logboek', tooltip: 'Wie heeft wat gewijzigd, wanneer en waarom.', phase: 1 },
];

export const CURRENT_PHASE = 1;
