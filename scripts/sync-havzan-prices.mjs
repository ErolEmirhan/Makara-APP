/**
 * One-time price migration: Havzan -> existing Bosna and Suriçi products only.
 * Preview: FIRESTORE_ACCESS_TOKEN=... node scripts/sync-havzan-prices.mjs
 * Apply:   FIRESTORE_ACCESS_TOKEN=... node scripts/sync-havzan-prices.mjs --apply
 * Use a short-lived OAuth token from an authorized Firebase/Google Cloud account.
 * Never use a cached menu as the source, create a product, or infer a price.
 */
import { pathToFileURL } from 'node:url'

const projects = { havzan: 'makara-16344', bosna: 'makara-202a7', surici: 'makarasurici' }
export const normalizeName = (name) => String(name ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('tr-TR')
const priceNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const field = (v) => {
  if (!v) return undefined
  if ('stringValue' in v) return v.stringValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return Number(v.doubleValue)
  return undefined
}
const decode = (d) => ({ ref: d.name, docId: d.name.split('/').at(-1), updateTime: d.updateTime, ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([k,v]) => [k,field(v)])) })
const base = (project) => `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`

async function request(url, token, body) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(25000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Firestore HTTP ${res.status} (${new URL(url).pathname})`)
  return res.json()
}

async function list(project, collection, fields, token) {
  const all = []
  let pageToken
  do {
    const url = new URL(`${base(project)}/${collection}`)
    url.searchParams.set('pageSize', '200')
    for (const f of fields) url.searchParams.append('mask.fieldPaths', f)
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const data = await request(url, token)
    if (!data) throw new Error(`${project}/${collection}: missing collection`)
    all.push(...(data.documents || []).map(decode))
    pageToken = data.nextPageToken
  } while (pageToken)
  if (!all.length) throw new Error(`${project}/${collection}: no records`)
  return all
}

const categoryName = (p, categories) => {
  const found = categories.filter((c) => String(c.docId) === String(p.category_id) || (c.id != null && String(c.id) === String(p.category_id)))
  return found.length === 1 ? normalizeName(found[0].name) : ''
}

export function makePlan(source, target) {
  const byName = new Map()
  for (const p of source.products) {
    const key = normalizeName(p.name)
    if (!key) continue
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(p)
  }

  const rows = [], conflicts = []
  for (const p of target.products) {
    const key = normalizeName(p.name)
    let matches = key ? (byName.get(key) || []) : []
    if (matches.length > 1) {
      const category = categoryName(p, target.categories)
      matches = category ? matches.filter((s) => categoryName(s, source.categories) === category) : []
    }
    if (matches.length !== 1 || !priceNumber(matches[0].price) || !priceNumber(p.price) || !p.updateTime) {
      conflicts.push({ name: p.name ?? '', docId: p.docId, matches: matches.length, reason: 'unmatched, ambiguous, or invalid price/updateTime' })
      continue
    }
    rows.push({ target: p, source: matches[0], price: matches[0].price, changed: p.price !== matches[0].price })
  }
  return { rows, conflicts }
}

const encodePrice = (p) => Number.isInteger(p) ? { integerValue: String(p) } : { doubleValue: p }
const metaWrite = (project, id, fields, existing) => ({
  update: { name: `projects/${project}/databases/(default)/documents/meta/${id}`, fields },
  updateMask: { fieldPaths: Object.keys(fields) },
  currentDocument: existing ? { updateTime: existing.updateTime } : { exists: false },
})

async function snapshot(project, token, isTarget) {
  const [products, categories, prices, menu] = await Promise.all([
    list(project, 'products', ['id', 'name', 'price', 'category_id'], token),
    list(project, 'categories', ['id', 'name'], token),
    isTarget ? request(`${base(project)}/meta/prices`, token) : null,
    isTarget ? request(`${base(project)}/meta/menu`, token) : null,
  ])
  return { project, products, categories, prices, menu }
}

export function writesFor(target, plan, now = Date.now()) {
  if (plan.conflicts.length || plan.rows.length !== target.products.length) throw new Error('Refusing incomplete plan')
  const writes = plan.rows.map(({ target: p, price, changed }) => changed ? {
    update: { name: p.ref, fields: { price: encodePrice(price) } },
    updateMask: { fieldPaths: ['price'] },
    currentDocument: { updateTime: p.updateTime },
  } : { verify: p.ref, currentDocument: { updateTime: p.updateTime } })
  const products = Object.fromEntries(plan.rows.map(({ target: p, price }) => [
    p.docId, { mapValue: { fields: { p: encodePrice(price), n: { stringValue: p.name } } } }
  ]))
  writes.push(metaWrite(target.project, 'prices', {
    updatedAt: { integerValue: String(now) }, products: { mapValue: { fields: products } },
  }, target.prices))
  writes.push(metaWrite(target.project, 'menu', {
    updatedAt: { integerValue: String(now) }, by: { stringValue: 'patron' }, reason: { stringValue: 'price-sync-havzan' },
  }, target.menu))
  if (writes.length > 500) throw new Error('Too many records for a single atomic branch commit')
  return writes
}

async function main() {
  const token = process.env.FIRESTORE_ACCESS_TOKEN
  if (!token) throw new Error('Set FIRESTORE_ACCESS_TOKEN to a short-lived authorized OAuth token')
  if (process.argv.slice(2).some((a) => a !== '--apply')) throw new Error('Unknown argument')
  const apply = process.argv.includes('--apply')
  const source = await snapshot(projects.havzan, token, false)
  const targets = await Promise.all([snapshot(projects.bosna, token, true), snapshot(projects.surici, token, true)])
  const plans = targets.map(target => makePlan(source, target))
  for (const [i, plan] of plans.entries()) {
    console.log(JSON.stringify({ project: targets[i].project, matched: plan.rows.length, changed: plan.rows.filter(r => r.changed).length, conflicts: plan.conflicts, changes: plan.rows.filter(r => r.changed).map(r => ({ name: r.target.name, before: r.target.price, after: r.price })) }, null, 2))
  }
  if (plans.some(p => p.conflicts.length)) throw new Error('No changes applied: unresolved product matches')
  const writes = targets.map((target, i) => writesFor(target, plans[i]))
  if (!apply) { console.log('Dry run only — no database writes'); return }
  const latestSource = await snapshot(projects.havzan, token, false)
  const fingerprint = (s) => JSON.stringify(s.products.map(p => [p.docId, p.name, p.price, p.category_id, p.updateTime]).sort())
  if (fingerprint(latestSource) !== fingerprint(source)) throw new Error('Havzan changed during preview; retry')
  // Each branch is atomic; independent Firebase projects do not share a transaction.
  for (const [i, target] of targets.entries()) {
    const commit = await request(`${base(target.project)}:commit`, token, { writes: writes[i] })
    if (!commit || commit.writeResults?.length !== writes[i].length) throw new Error(`${target.project}: commit not confirmed`)
    const actual = await list(target.project, 'products', ['id', 'name', 'price', 'category_id'], token)
    const expected = new Map(plans[i].rows.map(r => [r.target.docId, r.price]))
    if (actual.length !== target.products.length || actual.some(p => expected.get(p.docId) !== p.price)) throw new Error(`${target.project}: verification failed`)
    console.log(`${target.project}: VERIFIED (${actual.length} existing products; no additions)`)
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exitCode = 1 })
