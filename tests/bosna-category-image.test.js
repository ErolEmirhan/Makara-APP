const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { createCategoryNoteJob, appendReceiptFeed } = require('../electron/bosna-category-note');
const { rasterToPng, decodeRaster, createCategoryImageJob } = require('../electron/bosna-category-image');
const raster = { width: 9, height: 2, bits: Buffer.from([0x80,0x80,0x00,0x00]).toString('base64') };
const base = {activeBranchKey:'bosna',data:{branchKey:'bosna',type:'print_category_image',staffId:42,categoryId:'2',raster},staff:{is_manager:true},
  categories:[{id:1,name:'Mutfak'},{id:2,name:'Bar'}],printerAssignments:[{category_id:1,printerName:'X'},{category_id:2,printerName:'Z'}]};
test('PNG is true 1-bit grayscale; exact scanline bits and dimensions', () => {
  const png = rasterToPng(raster);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),9);
  assert.equal(png.readUInt32BE(20),2);
  assert.equal(png[24],1); assert.equal(png[25],0);
  let offset=8; const idat=[];
  while(offset<png.length){
    const len=png.readUInt32BE(offset);const type=png.subarray(offset+4,offset+8).toString();
    if(type==='IDAT')idat.push(png.subarray(offset+8,offset+8+len));offset+=len+12;
  }
  assert.deepEqual(inflateSync(Buffer.concat(idat)),Buffer.from([0,0x7f,0x7f,0,0xff,0xff]));
});
test('malformed and oversized raster rejected without decoding external content', () => {
  for(const invalid of [null,{...raster,width:385},{...raster,height:1153},{...raster,bits:'https://bad'}, {...raster,bits:'aaaa'}, {...raster,bits:'////////'}]){
    assert.throws(()=>decodeRaster(invalid),/geçersiz/);
  }
});
test('selected category exactly, no fallback, no price or client HTML', () => {
  const job=createCategoryImageJob({...base,data:{...base.data,html:'<script>bad</script>'}});
  assert.equal(job.printerName,'Z');
  assert.match(job.html,/data:image\/png;base64,/);
  assert.doesNotMatch(job.html,/<script>|TOPLAM|MÜDÜR NOTU/);
  assert.match(appendReceiptFeed(job.html,'bosna'),/height:15mm/);
  assert.throws(()=>createCategoryImageJob({...base,printerAssignments:[base.printerAssignments[0]]}),/atanmamış/);
  assert.throws(()=>createCategoryImageJob({...base,staff:{is_chef:true}}),/yetki/);
  assert.throws(()=>createCategoryImageJob({...base,activeBranchKey:'makara'}),/Bosna/);
});
test('actual caisse action prints image only from selected category; note continues to work', async () => {
  const src=readFileSync(require.resolve('../electron/main.js'),'utf8');
  const fn=src.slice(src.indexOf('async function processMobileActionPayload(data)'),src.indexOf('async function handleFirestoreMobileAction(docSnap)'));
  const printed=[]; let staff=base.staff;
  const ctx=vm.createContext({activeBranchKey:'bosna',firestore:{},firebaseDoc:()=> 'staff-ref',
    firebaseFirestoreModule:{getDocFromServer:async()=>({exists:()=>true,data:()=>staff})},
    withFirestoreTimeout:async(p)=>p,createCategoryImageJob,createCategoryNoteJob,db:Object.freeze({categories:base.categories,printerAssignments:base.printerAssignments}),
    enqueueHtmlPrint:async(...args)=>{printed.push(args);return true;}});
  const handler=vm.runInContext(fn+'\nprocessMobileActionPayload',ctx);
  const result=await handler(base.data);
  assert.equal(result.success,true);assert.equal(printed[0][0],'Z');assert.equal(printed[0][2].requireBranch,'bosna');
  await handler({...base.data,type:'print_category_note',note:'Test'});
  assert.match(printed[1][1],/MÜDÜR NOTU/);
  staff={is_chef:true};
  await assert.rejects(handler({...base.data,staffIsManager:true}),/yetki/);
  assert.equal(printed.length,2);
  ctx.activeBranchKey='makarasur';await assert.rejects(handler(base.data),/Bosna/);
});
test('image needs an exclusive claim like a note and terminal cleanup only affects image data', () => {
  const src=readFileSync(require.resolve('../electron/main.js'),'utf8');
  const fn=src.slice(src.indexOf('function mobileCategoryImageCleanup(data)'),src.indexOf('async function handleFirestoreMobileOrder(docSnap)'));
  const [cleanup,needsClaim]=vm.runInNewContext(fn+'\n[mobileCategoryImageCleanup,mobileCategoryPrintNeedsClaim]');
  assert.equal(cleanup(base.data).raster,null);
  assert.equal(Object.keys(cleanup({type:'print_category_note'})).length,0);
  assert.equal(needsClaim(base.data),true);assert.equal(needsClaim({type:'print_category_note'}),true);assert.equal(needsClaim({type:'order'}),false);
});
