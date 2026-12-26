const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { createCategoryNoteJob, canSendCategoryNote, appendReceiptFeed, appendRawReceiptFeed } = require('../electron/bosna-category-note');
const base = {
  activeBranchKey: 'bosna',
  data: { branchKey: 'bosna', categoryId: '2', note: 'Buz hazırlayın\n<test>', staffId: 42 },
  staff: { name: 'Müdür', surname: '&', is_manager: true },
  categories: [{ id: 1, name: 'Mutfak' }, { id: 2, name: 'Sıcak İçecekler' }],
  printerAssignments: [{ printerName: 'Mutfak', category_id: 1 }, { printerName: 'Bar', category_id: 2 }],
};
test('exact category printer, Turkish text, escaped markup and sender', () => {
  const job = createCategoryNoteJob(base);
  assert.equal(job.printerName, 'Bar');
  assert.match(job.html, /MÜDÜR NOTU/);
  assert.match(job.html, /Sıcak İçecekler/);
  assert.match(job.html, /Buz hazırlayın\n&lt;test&gt;/);
  assert.match(job.html, /Müdür &amp;/);
  assert.doesNotMatch(job.html, /<test>/);
});
test('only Bosna manager, admin, boss; not chef or staff', () => {
  for (const role of ['is_manager', 'is_admin', 'is_boss']) assert.ok(canSendCategoryNote({ [role]: true }, 'bosna'));
  for (const invalid of [{ is_chef: true }, { is_manager: 'false' }, { is_manager: true, deleted: true }, null]) assert.throws(() => createCategoryNoteJob({ ...base, staff: invalid }), /yetki/);
  assert.throws(() => createCategoryNoteJob({ ...base, activeBranchKey: 'makara' }), /Bosna/);
  assert.throws(() => createCategoryNoteJob({ ...base, data: { ...base.data, branchKey: 'makarasur' } }), /Bosna/);
});
test('no fallback printer, invalid category or empty/long notes', () => {
  assert.throws(() => createCategoryNoteJob({ ...base, printerAssignments: [base.printerAssignments[0]] }), /atanmamış/);
  assert.throws(() => createCategoryNoteJob({ ...base, data: { ...base.data, categoryId: '3' } }), /bulunamadı/);
  for (const note of ['', ' ', 'x'.repeat(501)]) assert.throws(() => createCategoryNoteJob({ ...base, data: { ...base.data, note } }), /karakter/);
});
test('Bosna-only feed, common HTML path and legacy text', () => {
  const html = '<html><body>Fiş</body></html>';
  assert.match(appendReceiptFeed(html, 'bosna'), /Fiş<div[^>]+height:15mm[^>]+><\/div><\/body>/);
  assert.equal(appendRawReceiptFeed('Fiş', 'bosna'), 'Fiş' + '\r\n'.repeat(5));
  for (const branch of ['makara', 'makarasur', 'sultansomati']) {
    assert.equal(appendReceiptFeed(html, branch), html);
    assert.equal(appendRawReceiptFeed('Fiş', branch), 'Fiş');
  }
});
test('actual kasa handler routes only to target printer and ignores client role hints', async () => {
  const src = readFileSync(require.resolve('../electron/main.js'), 'utf8');
  const fn = src.slice(src.indexOf('async function processMobileActionPayload(data)'), src.indexOf('async function handleFirestoreMobileAction(docSnap)'));
  const printed = [];
  let staff = base.staff;
  const db = Object.freeze({ categories: base.categories, printerAssignments: base.printerAssignments });
  const ctx = vm.createContext({
    activeBranchKey: 'bosna', firestore: {}, firebaseDoc: () => 'staff-ref',
    firebaseFirestoreModule: { getDocFromServer: async () => ({ exists: () => true, data: () => staff }) },
    withFirestoreTimeout: async (p) => p, createCategoryNoteJob, db,
    enqueueHtmlPrint: async (...args) => { printed.push(args); return true; },
  });
  const handler = vm.runInContext(fn + '\nprocessMobileActionPayload', ctx);
  const result = await handler({ ...base.data, type: 'print_category_note' });
  assert.equal(result.success, true);
  assert.equal(printed.length, 1);
  assert.equal(printed[0][0], 'Bar');
  assert.equal(printed[0][2].requireBranch, 'bosna');
  staff = { is_chef: true };
  await assert.rejects(handler({ ...base.data, type: 'print_category_note', staffIsManager: true }), /yetki/);
  assert.equal(printed.length, 1);
  ctx.activeBranchKey = 'makara';
  await assert.rejects(handler({ ...base.data, type: 'print_category_note' }), /Bosna/);
  assert.equal(printed.length, 1);
});
