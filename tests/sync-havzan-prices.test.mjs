import test from 'node:test'
import assert from 'node:assert/strict'
import { makePlan, writesFor } from '../scripts/sync-havzan-prices.mjs'
const doc = (id, name, price, category_id='1') => ({docId:id,ref:'products/'+id,name,price,category_id,updateTime:'2027-01-01T00:00:00Z'})
const dataset = products => ({project:'target',products,categories:[{docId:'1',name:'Sıcak'},{docId:'2',name:'Soğuk'}]})
test('only matching existing target products, price-only updates and unchanged verify', () => {
 const source=dataset([doc('a','  ÇİLEKLİ  WAFFLE ',190), doc('b','Latte',120),doc('c','Extra',300)])
 const target=dataset([doc('x','Çilekli waffle',150),doc('y','Latte',120)])
 const plan=makePlan(source,target)
 assert.equal(plan.conflicts.length,0)
 assert.deepEqual(plan.rows.map(r=>[r.target.docId,r.price,r.changed]),[['x',190,true],['y',120,false]])
 const writes=writesFor(target,plan,1)
 assert.deepEqual(writes[0].updateMask.fieldPaths,['price'])
 assert.equal(writes[1].verify,'products/y')
 assert.deepEqual(Object.keys(writes[2].update.fields.products.mapValue.fields),['x','y'])
})
test('refuses unmatched or ambiguous products',()=>{
 const target=dataset([doc('x','Latte',100),doc('y','Not found',50)])
 const plan=makePlan(dataset([doc('a','Latte',120),doc('b','Latte',130)]),target)
 assert.equal(plan.conflicts.length,2)
 assert.throws(()=>writesFor(target,plan))
})
test('duplicate names are matched only when category disambiguates',()=>{
 const plan=makePlan(dataset([doc('a','Latte',120,'1'),doc('b','Latte',130,'2')]),dataset([doc('x','Latte',100,'2')]))
 assert.equal(plan.rows[0].price,130)
})
