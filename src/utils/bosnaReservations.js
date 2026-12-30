export const RESERVATION_COLLECTION = 'bosna_reservations';
export const RESERVATION_DOCUMENT = 'schedule';
export const HOLD_BEFORE = 60 * 60000;
export const HOLD_AFTER = 30 * 60000;
export const BOOKING_GAP = 120 * 60000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });
export const istanbulDay = (now = Date.now()) => {
  const parts = Object.fromEntries(dayFormat.formatToParts(now).map(p => [p.type, p.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
};
export const isPhysicalTable = table => /^(inside|outside)-[1-9]\d*$/.test(String(table?.id || table || ''));
export const reservationKey = r => r.id + ':' + r.updatedAt;
export const isPending = r => r.status === 'scheduled';
export function reservationTime(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const stamp = Date.parse(date + 'T' + time + ':00+03:00');
  return Number.isFinite(stamp) && istanbulDay(stamp) === date ? stamp : NaN;
}
export function readReservations(data) {
  return (Array.isArray(data?.reservations) ? data.reservations : []).filter(r =>
    r && typeof r.id === 'string' && isPhysicalTable(r.tableId) &&
    typeof r.tableName === 'string' && typeof r.date === 'string' && typeof r.time === 'string' &&
    Number.isInteger(r.people) && r.people > 0 && Number.isFinite(r.startAt) && ['scheduled','arrived','cancelled'].includes(r.status)
  ).sort((a,b) => a.startAt - b.startAt);
}
export function todaysReservations(rows, now = Date.now()) {
  return rows.filter(r => isPending(r) && r.date === istanbulDay(now) && now <= r.startAt + HOLD_AFTER);
}
export function activeReservation(rows, tableId, now = Date.now()) {
  return todaysReservations(rows, now).find(r => r.tableId === tableId && now >= r.startAt - HOLD_BEFORE) || null;
}
export function reservationWarning(r) {
  return r.tableName + ' rezerve! Saat ' + r.time + "'de " + r.people + ' kişi gelecek.' +
    (r.guest ? '\nMisafir: ' + r.guest : '') + '\n\nBu masaya sipariş girmeye devam edilsin mi?';
}
export const canManageBosnaReservations = (staff, branch) => branch === 'bosna' && !!staff?.id && !!(staff?.is_manager || staff?.is_admin || staff?.is_boss);
export function applyReservationCommand(rows, command, tables, actor, now = Date.now()) {
  const old = rows.find(r => r.id === command.id);
  const action = command.action;
  if (action !== 'create') {
    if (!old || !isPending(old)) throw Error('Rezervasyon artık aktif değil.');
    if (old.updatedAt !== command.expectedUpdatedAt) throw Error('Rezervasyon başka bir cihazda değişti. Tekrar açın.');
  }
  const recent = rows.filter(r => r.startAt >= now - 7 * 86400000);
  const updatedAt = Math.max(now, (old?.updatedAt || 0) + 1);
  if (action === 'arrived' || action === 'cancelled') {
    if (action === 'arrived' && old.date !== istanbulDay(now)) throw Error('Misafir geldi işlemi yalnızca rezervasyon gününde yapılabilir.');
    return recent.map(r => r.id === old.id ? { ...r, status: action, updatedAt, updatedBy: actor } : r);
  }
  if (!['create','edit'].includes(action)) throw Error('Geçersiz işlem.');
  const input = command.input || {};
  const table = tables.find(t => t.id === input.tableId && isPhysicalTable(t));
  if (!table) throw Error('Geçerli bir salon masası seçin.');
  const startAt = reservationTime(input.date, input.time);
  if (!Number.isFinite(startAt) || startAt + 59999 < now || startAt > now + 365 * 86400000) throw Error('Bugünden itibaren en fazla bir yıl içinde geçerli bir tarih ve saat seçin.');
  const people = Number(input.people);
  if (!Number.isInteger(people) || people < 1 || people > 99) throw Error('Kişi sayısı 1–99 arasında olmalı.');
  if (recent.some(r => r.id !== command.id && r.status !== 'cancelled' && r.tableId === table.id && Math.abs(r.startAt - startAt) < BOOKING_GAP)) {
    throw Error('Bu masanın yakın saatlerde rezervasyonu var. Arada en az 2 saat bırakın veya başka masa seçin.');
  }
  if (action === 'create' && (old || recent.length >= 400)) throw Error('Rezervasyon kaydedilemedi; liste dolu ya da kayıt zaten var.');
  const record = {
    id: command.id, tableId: table.id, tableName: (table.type === 'outside' ? 'Dış · ' : 'İç · ') + (table.name || 'Masa ' + table.number),
    date: input.date, time: input.time, startAt, people,
    guest: String(input.guest || '').trim().slice(0,80),
    note: String(input.note || '').trim().slice(0,240),
    status: 'scheduled', createdAt: old?.createdAt || now, createdBy: old?.createdBy || actor, updatedAt, updatedBy: actor,
  };
  return [...recent.filter(r => r.id !== record.id), record].sort((a,b) => a.startAt - b.startAt);
}
