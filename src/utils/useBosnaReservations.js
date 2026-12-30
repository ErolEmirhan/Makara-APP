import { useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, runTransaction } from 'firebase/firestore';
import { RESERVATION_COLLECTION, RESERVATION_DOCUMENT, readReservations, applyReservationCommand, activeReservation } from './bosnaReservations';

export function useBosnaReservations(db, enabled) {
  const [state, setState] = useState({ rows: [], ready: false, error: '', db: null });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled || !db) return;
    let alive = true;
    setNow(Date.now());
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 10000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    const unsub = onSnapshot(doc(db, RESERVATION_COLLECTION, RESERVATION_DOCUMENT),
      snap => { if (alive) setState({ rows: readReservations(snap.data()), ready: true, error: '', db }); },
      () => { if (alive) setState(prev => ({ rows: prev.db === db ? prev.rows : [], ready: false, error: 'Rezervasyon bağlantısı kurulamadı.', db })); });
    return () => { alive = false; unsub(); clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [db, enabled]);
  const rows = enabled && db && state.db === db ? state.rows : [];
  const ready = !!(enabled && db && state.db === db && state.ready);
  const error = enabled && state.db === db ? state.error : '';
  const save = useCallback(async (command, tables, actor) => {
    if (!enabled || !db) throw Error('Rezervasyon bağlantısı hazır değil.');
    const ref = doc(db, RESERVATION_COLLECTION, RESERVATION_DOCUMENT);
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const reservations = applyReservationCommand(readReservations(snap.data()), command, tables, actor);
      tx.set(ref, { reservations, updatedAt: Date.now() });
    });
  }, [db, enabled]);
  const active = tableId => activeReservation(rows, tableId, now);
  return { rows, ready, error, now, save, active };
}
