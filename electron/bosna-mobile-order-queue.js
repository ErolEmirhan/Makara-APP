/**
 * Bosna'nın Firestore pending siparişlerini tek tüketiciyle, oluşma zamanına göre işler.
 * Snapshot'ın tam listesini alır; silinen/alınan kayıtları sıradan çıkarır.
 * Başka şubelerin kayıtlarını asla işleyiciye iletmez.
 */
function createdAtMs(doc) {
  const value = doc.data()?.createdAt;
  if (!value) return Infinity;
  const ms = typeof value.toMillis === 'function' ? value.toMillis() : Date.parse(value);
  return Number.isFinite(ms) ? ms : Infinity;
}

function compareDocs(a, b) {
  const timeA = createdAtMs(a);
  const timeB = createdAtMs(b);
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;
  return String(a.id).localeCompare(String(b.id));
}

function createBosnaMobileOrderQueue({ handle, isActive = () => true, onError = () => {} }) {
  let pending = new Map();
  let running = false;
  let stopped = false;
  let inFlight = null;

  async function drain() {
    if (running || stopped || !isActive()) return;
    running = true;
    try {
      while (!stopped && isActive() && pending.size > 0) {
        const doc = [...pending.values()].sort(compareDocs)[0];
        pending.delete(doc.id);
        inFlight = doc.id;
        try {
          await handle(doc);
        } catch (err) {
          onError(err, doc.id);
        } finally {
          inFlight = null;
        }
      }
    } finally {
      running = false;
    }
  }

  function replace(docs) {
    if (stopped || !isActive()) return;
    const next = new Map();
    for (const doc of docs || []) {
      if (!doc || doc.id == null || doc.id === inFlight) continue;
      const data = doc.data();
      if (!data || data.status !== 'pending' || (data.branchKey && data.branchKey !== 'bosna')) continue;
      next.set(doc.id, doc);
    }
    pending = next;
    void drain();
  }

  function stop() {
    stopped = true;
    pending.clear();
  }

  return { replace, stop };
}

module.exports = { createBosnaMobileOrderQueue };
