// Bosna only: a manager's operational note, never an order or sale.
const CATEGORY_NOTE_LIMIT = 500;

const flag = (value) => value === true || value === 1 || value === '1' || value === 'true';
function canSendCategoryNote(staff, branchKey) {
  return branchKey === 'bosna' && !!staff && !flag(staff.deleted) &&
    (!staff.branchKey || staff.branchKey === 'bosna') &&
    ['is_manager', 'isManager', 'is_admin', 'isAdmin', 'is_boss', 'isBoss'].some((key) => flag(staff[key]));
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function createCategoryNoteJob({ activeBranchKey, data, staff, categories, printerAssignments, now = new Date() }) {
  if (activeBranchKey !== 'bosna' || data?.branchKey !== 'bosna') throw new Error('Not gönderme yalnızca Bosna şubesinde kullanılabilir.');
  if (!canSendCategoryNote(staff, activeBranchKey)) throw new Error('Not göndermek için müdür yetkisi gerekir.');
  const note = typeof data.note === 'string' ? data.note.trim() : '';
  if (!note || note.length > CATEGORY_NOTE_LIMIT) throw new Error('Not 1–500 karakter olmalıdır.');
  if (data.categoryId == null || String(data.categoryId).trim() === '') throw new Error('Kategori seçiniz.');
  const category = (categories || []).find((item) => String(item.id) === String(data.categoryId));
  if (!category) throw new Error('Kategori kasada bulunamadı.');
  const assignment = (printerAssignments || []).find((a) =>
    String(a.category_id) === String(category.id) && String(a.printerName || '').trim()
  );
  if (!assignment) throw new Error(category.name + ' kategorisine yazıcı atanmamış.');
  const sender = [staff.name, staff.surname].filter(Boolean).join(' ').trim() || 'Müdür';
  const date = now.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>
    @page {size:58mm auto;margin:0}
    *{box-sizing:border-box;color:#000}
    body{font-family:Arial,sans-serif;margin:0;padding:2mm;width:54mm;font-size:12px}
    h1{font-size:18px;margin:0;text-align:center;font-weight:900}
    h2{font-size:15px;margin:5px 0;text-align:center;overflow-wrap:anywhere}
    .meta{font-size:11px;overflow-wrap:anywhere;border-bottom:1px dashed #000;padding:5px 0}
    .note{font-size:16px;line-height:1.35;font-weight:bold;white-space:pre-wrap;overflow-wrap:anywhere;padding:8px 0}
    </style></head><body><h1>MÜDÜR NOTU</h1><h2>${escapeHtml(category.name)}</h2>
    <div class="meta">${escapeHtml(sender)}<br>${escapeHtml(date)}</div>
    <div class="note">${escapeHtml(note)}</div></body></html>`;
  return { printerName: assignment.printerName, categoryName: category.name, html };
}

function appendReceiptFeed(html, branchKey) {
  if (branchKey !== 'bosna') return html;
  const spacer = '<div aria-hidden="true" style="display:block!important;clear:both;height:15mm!important;min-height:15mm!important;flex-shrink:0!important;break-inside:avoid;margin:0!important;padding:0!important;border:0!important"></div>';
  return /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, spacer + '$&') : html + spacer;
}

function appendRawReceiptFeed(text, branchKey) {
  return branchKey === 'bosna' ? String(text) + '\r\n'.repeat(5) : text;
}

module.exports = { canSendCategoryNote, createCategoryNoteJob, appendReceiptFeed, appendRawReceiptFeed };
