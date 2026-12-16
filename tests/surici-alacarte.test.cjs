const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname,'..');
const main = fs.readFileSync(path.join(root,'electron/main.js'),'utf8');
test('Mevcut yerel veritabanı kapsamı aynen korunur', () => {
  const code=main.slice(main.indexOf('const BRANCH_SCOPED_DB_KEYS'),main.indexOf('function initDefaultData()'));
  const db={dataScope:'shared',staff:[{name:'Suriçi'}],sales:[{id:2}]};
  const ctx=vm.createContext({db,saveDatabase:()=>{},flushSaveDatabaseSync:()=>{},writeLog:()=>{},adisyonHistoryCache:null});
  vm.runInContext(code,ctx);
  assert.equal(vm.runInContext("localDataScopeFor('makarasur')",ctx),'shared');
  assert.equal(vm.runInContext("localDataScopeFor('bosna')",ctx),'bosna');
  vm.runInContext("ensureLocalDataScope('makarasur','açılış')",ctx);
  assert.equal(db.staff[0].name,'Suriçi');assert.equal(db.sales[0].id,2);
});
test('Dış salon 1–11, eski veritabanı kimlikleri değişmez',()=>{
  assert.match(main,/MAKARA_SURICI_ACTIVE_OUTSIDE_COUNT = 11/);
  assert.match(main,/MAKARA_SURICI_OUTSIDE_TABLE_NUMBERS = \[61, 62, 63, 64, 65, 66, 67, 68, 71, 72, 73, 74/);
});
test('Suriçi mobil QR ve Firebase yönü doğru',()=>{
  assert.match(main,/makarasur: 'https:\/\/makarasuricimobilpersonel\.vercel\.app\/'/);
  assert.match(main,/projectId: "makarasurici"/);
  assert.match(main,/tablesFirebaseApp\?\.options\?\.projectId !== 'makarasurici'/);
  assert.match(main,/docSnap\.ref\?\.firestore !== tablesFirestore/);
  const app=fs.readFileSync(path.join(root,'src/App.jsx'),'utf8');
  assert.doesNotMatch(app,/showSuriciNameModal|suriciGuestName|Suriçi otomatik adisyon yazdırma/);
});
