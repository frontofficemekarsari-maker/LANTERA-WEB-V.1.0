import tempatLahirData from './tempatLahirData.json';

export const TEMPAT_LAHIR_OPTIONS: string[] = tempatLahirData;

export const LUAR_NEGERI_TEMPAT_LAHIR_OPTION = 'Luar Negeri / Input Manual';

export const PRIORITAS_TEMPAT_LAHIR_OPTIONS: string[] = [
  'Banjar',
  'Ciamis',
  'Tasikmalaya',
  'Garut',
  'Cilacap',
];

export function normalizeTempatLahir(value: string): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

const STANDARD_TEMPAT_LAHIR_MAP = new Map<string, string>(
  TEMPAT_LAHIR_OPTIONS.map((name) => [normalizeTempatLahir(name), name])
);

export function findStandardTempatLahir(value: string): string | null {
  const key = normalizeTempatLahir(value);
  if (!key) return null;
  return STANDARD_TEMPAT_LAHIR_MAP.get(key) || null;
}

// Ordered priority options verified against normalized master list
export const RESOLVED_PRIORITAS_TEMPAT_LAHIR: string[] = PRIORITAS_TEMPAT_LAHIR_OPTIONS.map(
  (name) => findStandardTempatLahir(name) || name
);
