import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createWorkspace, documentStatus, documentTotals, duplicateDocument, lineTotal, loadWorkspace, newDocument,
  newPayment, readBackup, STORAGE_KEY, toInvoiceCsv, upsertDocument,
} from './workspace-data.js'

function mockStorage(context, entries) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return entries.size },
      key(index) { return [...entries.keys()][index] ?? null },
      getItem(key) { return entries.get(key) ?? null },
      setItem(key, value) { entries.set(key, value) },
    },
  })
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
}

test('loads and copies one compatible workspace while preserving previous storage', context => {
  const previous = createWorkspace()
  const encoded = JSON.stringify(previous)
  const incomplete = { ...previous, sequence: undefined }
  const entries = new Map([
    ['previous.workspace.v1', encoded],
    ['another.workspace.v1', JSON.stringify(incomplete)],
    ['unrelated.workspace.v1', '{'],
    ['other.settings', encoded],
  ])
  mockStorage(context, entries)

  assert.deepEqual(loadWorkspace(), previous)
  assert.equal(entries.get('previous.workspace.v1'), encoded)
  assert.equal(entries.get('unrelated.workspace.v1'), '{')
  assert.deepEqual(JSON.parse(entries.get(STORAGE_KEY)), previous)

  const current = createWorkspace(false)
  entries.set(STORAGE_KEY, JSON.stringify(current))
  assert.deepEqual(loadWorkspace(), current)
})

test('does not choose between ambiguous workspaces and respects an existing in-memory workspace', context => {
  const first = createWorkspace(false)
  const second = createWorkspace(false)
  first.settings.businessName = 'First workspace'
  second.settings.businessName = 'Second workspace'
  const entries = new Map([
    ['first.workspace.v1', JSON.stringify(first)],
    ['second.workspace.v1', JSON.stringify(second)],
  ])
  mockStorage(context, entries)

  const sample = loadWorkspace()
  assert.ok(sample.documents.length > 0)
  assert.notEqual(sample.settings.businessName, first.settings.businessName)
  assert.notEqual(sample.settings.businessName, second.settings.businessName)

  entries.delete(STORAGE_KEY)
  entries.delete('second.workspace.v1')
  const fallback = createWorkspace(false)
  assert.equal(loadWorkspace(fallback), fallback)
  assert.equal(entries.has(STORAGE_KEY), false)
})

test('sample and blank workspaces survive a backup round trip', () => {
  const sample = createWorkspace()
  assert.deepEqual(readBackup(JSON.stringify(sample)), sample)
  assert.equal(new Set(sample.documents.map(document => document.clientId)).size, 6)
  assert.deepEqual(sample.documents.map(document => documentStatus(document)), [
    'Unpaid', 'Partial', 'Overdue', 'Paid', 'Draft', 'Quote',
  ])

  const blank = createWorkspace(false)
  assert.deepEqual(readBackup(JSON.stringify(blank)), blank)
})

test('invoice numbers stay unique and increase after deletion and restore', () => {
  const workspace = createWorkspace(false)
  const draft = newDocument(workspace)
  const saved = upsertDocument(workspace, draft)
  assert.equal(draft.number, 'INV-001')
  assert.throws(() => upsertDocument(saved, { ...draft, id: 'another-document' }), /already uses this number/)

  const afterDelete = { ...saved, documents: [] }
  const restored = readBackup(JSON.stringify(afterDelete))
  assert.equal(newDocument(restored).number, 'INV-002')
})

test('conversion makes an independent invoice draft with the quote currency', () => {
  const workspace = createWorkspace()
  workspace.settings.currency = 'EUR'
  const quote = workspace.documents.find(document => document.type === 'quote')
  const invoice = duplicateDocument(workspace, quote, 'invoice')
  assert.equal(invoice.currency, quote.currency)
  assert.equal(invoice.label, 'Invoice')
  assert.equal(invoice.stage, 'draft')
  assert.equal(invoice.clientId, quote.clientId)
  assert.notEqual(invoice.items[0].id, quote.items[0].id)
  assert.deepEqual(invoice.payments, [])
  assert.equal(newDocument(workspace).currency, 'EUR')
})

test('totals round line items, discount, tax, and balance to cents', () => {
  assert.equal(lineTotal({ quantity: 1, rate: 1.005 }), 1.01)
  assert.equal(lineTotal({ quantity: 0.03, rate: 5.5 }), 0.17)
  assert.equal(lineTotal({ quantity: 0.03, rate: 7.5, discountRate: 40 }), 0.14)
  assert.equal(lineTotal({ quantity: 2, rate: 12.5, discountRate: 10 }), 22.5)
  assert.deepEqual(documentTotals({
    items: [{ quantity: 3, rate: 0.1 }], taxRate: 10, payments: [newPayment(0.02)],
  }), { subtotal: 0.30, tax: 0.03, total: 0.33, paid: 0.02, balance: 0.31 })
  assert.equal(documentTotals({ items: [{ quantity: 1, rate: 2.3 }], taxRate: 5, payments: [] }).tax, 0.12)
})

test('updates and backup restore both reject overpayments and invalid dates', () => {
  const workspace = createWorkspace()
  const document = workspace.documents[0]
  const overpaid = { ...document, payments: [newPayment(100_000)] }
  assert.throws(() => upsertDocument(workspace, overpaid), /payment balance/)
  const invalidDate = { ...document, issueDate: '2026-02-30' }
  assert.throws(() => upsertDocument(workspace, invalidDate), /issue date/)

  workspace.documents[0] = overpaid
  assert.throws(() => readBackup(JSON.stringify(workspace)), /payment balance/)
  workspace.documents[0] = invalidDate
  assert.throws(() => readBackup(JSON.stringify(workspace)), /issue date/)
})

test('CSV quotes client data and treats leading spreadsheet formulas as text', () => {
  const workspace = createWorkspace()
  workspace.clients[0].name = '=formula("customer, inc.")'
  const csv = toInvoiceCsv(workspace)
  assert.ok(csv.includes(`"'=formula(""customer, inc."")"`))
  assert.ok(csv.includes('"Currency"'))
})
