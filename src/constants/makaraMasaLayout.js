/** Makara Havzan (ana şube): numaralı masalar `inside-1` … `inside-100` */
export const MAKARA_HAVZAN_MAIN_TABLE_COUNT = 100;

/** Suriçi birleşik ekran + eski Havzan “dışarı” sırası (61–88, bazı numaralar yok) */
export const MAKARA_SURICI_OUTSIDE_TABLE_NUMBERS = Object.freeze([
  61, 62, 63, 64, 65, 66, 67, 68, 71, 72, 73, 74, 75, 76, 77, 78,
  81, 82, 83, 84, 85, 86, 87, 88,
]);

/** Makara Bosna: iç salon Masa 1–30, dış salon Masa 31–40 (+ 10 paket masası) */
export const MAKARA_BOSNA_INSIDE_TABLE_COUNT = 30;
export const MAKARA_BOSNA_OUTSIDE_TABLE_NUMBERS = Object.freeze([31, 32, 33, 34, 35, 36, 37, 38, 39, 40]);

/** Şubenin iç salon masa sayısı (Sultan kendi bölüm düzenini kullanır) */
export function getInsideTableCount(branchKey) {
  if (branchKey === 'makarasur') return 20;
  if (branchKey === 'bosna') return MAKARA_BOSNA_INSIDE_TABLE_COUNT;
  return MAKARA_HAVZAN_MAIN_TABLE_COUNT;
}

/** Şubenin dış salon masa numaraları (`outside-<numara>`) */
export const MAKARA_SURICI_ACTIVE_OUTSIDE_COUNT = 11;

export function getOutsideDisplayNumber(branchKey, n) {
  if (branchKey !== 'makarasur') return n;
  const idx = MAKARA_SURICI_OUTSIDE_TABLE_NUMBERS.indexOf(Number(n));
  return idx >= 0 ? idx + 1 : Number(n);
}

export function getOutsideTableName(branchKey, n) {
  const display = getOutsideDisplayNumber(branchKey, n);
  return branchKey === 'makarasur'
    ? `${display <= MAKARA_SURICI_ACTIVE_OUTSIDE_COUNT ? 'Dış Masa' : 'Eski Dış Masa'} ${display}`
    : `Masa ${display}`;
}

export function getOutsideTableNumbers(branchKey) {
  if (branchKey === 'makarasur') return MAKARA_SURICI_OUTSIDE_TABLE_NUMBERS.slice(0, MAKARA_SURICI_ACTIVE_OUTSIDE_COUNT);
  if (branchKey === 'bosna') return MAKARA_BOSNA_OUTSIDE_TABLE_NUMBERS;
  return [];
}
