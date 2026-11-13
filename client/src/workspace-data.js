export const STORAGE_KEY = 'duefolio.workspace.v1'
const VERSION = 1
const MAX_LINE_VALUE = 1_000_000

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'NZD', 'CHF', 'SGD', 'AED', 'ZAR', 'BRL', 'MXN', 'NGN', 'PHP']

const statusLabels = { Unpaid: 'Open', Partial: 'Partially paid', Quote: 'Issued' }

export function statusLabel(status) {
  return statusLabels[status] ?? status
}

const labels = { invoice: ['Invoice', 'Bill'], quote: ['Quote', 'Estimate'] }

function localDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function today() {
  return localDate(new Date())
}

function relativeDate(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function newId() {
  return globalThis.crypto.randomUUID()
}

export function newClient() {
  return { id: newId(), name: '', contact: '', email: '', phone: '', address: '' }
}

export function newLineItem() {
  return { id: newId(), description: '', quantity: 1, rate: 0, discountRate: 0 }
}

export function newPayment(amount, date = today(), method = '', note = '') {
  return { id: newId(), amount, date, method, note }
}

function decimalParts(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return { units: 0n, places: 0 }
  const [coefficient, exponent = '0'] = String(amount).split('e')
  const [whole, fraction = ''] = coefficient.split('.')
  const places = fraction.length - Number(exponent)
  const units = BigInt(whole + fraction)
  if (places < 0) return { units: units * 10n ** BigInt(-places), places: 0 }
  return { units, places }
}

function roundDecimal(units, places) {
  if (places <= 0) return units * 10n ** BigInt(-places)
  const scale = 10n ** BigInt(places)
  const quotient = units / scale
  const twiceRemainder = (units % scale) * 2n
  if (twiceRemainder >= scale) return quotient + 1n
  if (twiceRemainder < -scale) return quotient - 1n
  return quotient
}

function cents(value) {
  const { units, places } = decimalParts(value)
  return roundDecimal(units, places - 2)
}

export function money(amount, currency = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(amount)
}

function lineCents(item) {
  const quantity = decimalParts(item.quantity)
  const rate = decimalParts(item.rate)
  const discount = decimalParts(item.discountRate ?? 0)
  const percentRemaining = 100n * 10n ** BigInt(discount.places) - discount.units
  // Applying the percentage and converting to cents cancel each other's factor of 100.
  return roundDecimal(quantity.units * rate.units * percentRemaining, quantity.places + rate.places + discount.places)
}

export function lineTotal(item) {
  return Number(lineCents(item)) / 100
}

export function documentTotals(document) {
  const subtotal = document.items.reduce((sum, item) => sum + lineCents(item), 0n)
  const taxRate = decimalParts(document.taxRate)
  const tax = roundDecimal(subtotal * taxRate.units, taxRate.places + 2)
  const total = subtotal + tax
  const paid = document.payments.reduce((sum, payment) => sum + cents(payment.amount), 0n)
  const balance = total > paid ? total - paid : 0n
  return { subtotal: Number(subtotal) / 100, tax: Number(tax) / 100, total: Number(total) / 100, paid: Number(paid) / 100, balance: Number(balance) / 100 }
}

export function documentStatus(document, asOf = today()) {
  if (document.stage === 'draft') return 'Draft'
  if (document.type === 'quote') return document.stage === 'accepted' ? 'Accepted' : 'Quote'
  const { paid, balance } = documentTotals(document)
  if (balance === 0) return 'Paid'
  if (document.dueDate && document.dueDate < asOf) return 'Overdue'
  return paid > 0 ? 'Partial' : 'Unpaid'
}

function nextNumber(workspace, type) {
  const prefix = type === 'quote' ? workspace.settings.quotePrefix : workspace.settings.invoicePrefix
  const usedNumbers = new Set(workspace.documents.map(document => document.number.toLowerCase()))
  let sequence = workspace.sequence[type]
  let number
  do {
    number = `${prefix}${String(sequence).padStart(3, '0')}`
    sequence += 1
  } while (usedNumbers.has(number.toLowerCase()))
  return { number, sequence }
}

export function newDocument(workspace, type = 'invoice') {
  return {
    id: newId(), number: nextNumber(workspace, type).number, type, label: labels[type][0],
    currency: workspace.settings.currency, clientId: '', issueDate: today(), dueDate: relativeDate(14),
    items: [newLineItem()], taxRate: 0, notes: '', payments: [], stage: 'draft',
  }
}

export function duplicateDocument(workspace, document, type = document.type) {
  return {
    ...newDocument(workspace, type),
    label: type === document.type ? document.label ?? labels[type][0] : labels[type][0],
    clientId: document.clientId,
    currency: document.currency,
    items: document.items.map(item => ({ ...item, id: newId() })),
    taxRate: document.taxRate,
    notes: document.notes,
  }
}

export function upsertDocument(workspace, document) {
  const clientIds = new Set(workspace.clients.map(client => client.id))
  const record = readDocument(document, workspace, clientIds)
  const existing = workspace.documents.find(entry => entry.id === record.id)
  if (workspace.documents.some(entry => entry.id !== record.id && entry.number.toLowerCase() === record.number.toLowerCase())) {
    throw new Error('A document already uses this number.')
  }
  if (existing) {
    return { ...workspace, documents: workspace.documents.map(entry => entry.id === record.id ? record : entry) }
  }
  return {
    ...workspace,
    sequence: { ...workspace.sequence, [record.type]: nextNumber(workspace, record.type).sequence },
    documents: [record, ...workspace.documents],
  }
}

function addDemoRecords(workspace) {
  const businesses = [
    ['Northstar Studio', 'studio@northstar.example', '14 Market Street\nPortland, OR'],
    ['Fieldwork Collective', 'accounts@fieldwork.example', '86 King Street\nSeattle, WA'],
    ['Forma Goods', 'orders@forma.example', '27 Spring Street\nNew York, NY'],
    ['Common Ground', 'hello@commonground.example', '114 Grove Avenue\nAustin, TX'],
    ['Morrow Works', 'accounts@morrow.example', '63 Main Street\nDenver, CO'],
    ['Corner House', 'studio@cornerhouse.example', '12 Mission Street\nSan Francisco, CA'],
  ]
  workspace.clients = businesses.map(([name, email, address]) => ({ ...newClient(), name, email, address }))
  workspace.settings = { ...workspace.settings, businessName: 'Harbor Studio', email: 'billing@harbor.example', address: '40 Water Street\nPortland, OR 97204' }

  const examples = [
    { number: 'INV-106', stage: 'issued', issue: -4, due: 16, description: 'Brand identity system', rate: 3200, support: 450 },
    { number: 'INV-105', stage: 'issued', issue: -10, due: 10, description: 'Website design sprint', rate: 2400, support: 350, paid: 1000, paymentDate: -5 },
    { number: 'INV-104', stage: 'issued', issue: -31, due: -8, description: 'Product photography', rate: 1650, support: 200 },
    { number: 'INV-103', stage: 'issued', issue: -43, due: -20, description: 'Editorial campaign', rate: 3900, support: 600, paid: 4500, paymentDate: -28 },
    { number: 'INV-102', stage: 'draft', issue: -56, due: 20, description: 'Creative direction retainer', rate: 1800, support: 150 },
    { number: 'QUO-014', stage: 'issued', issue: -61, due: 24, description: 'Packaging design proposal', rate: 5200, support: 750 },
  ]
  workspace.documents = examples.map((example, index) => {
    const type = index === examples.length - 1 ? 'quote' : 'invoice'
    return {
      id: newId(), type, label: labels[type][0], number: example.number, currency: 'USD',
      clientId: workspace.clients[index].id, issueDate: relativeDate(example.issue), dueDate: relativeDate(example.due),
      stage: example.stage, taxRate: 0, notes: 'Thank you for working with us.',
      items: [
        { ...newLineItem(), description: example.description, rate: example.rate },
        { ...newLineItem(), description: 'Project coordination', rate: example.support },
      ],
      payments: example.paid ? [newPayment(example.paid, relativeDate(example.paymentDate), 'Bank transfer')] : [],
    }
  })
  workspace.sequence = { invoice: 107, quote: 15 }
}

export function createWorkspace(seed = true) {
  const workspace = {
    version: VERSION,
    settings: { businessName: '', email: '', address: '', currency: 'USD', invoicePrefix: 'INV-', quotePrefix: 'QUO-' },
    sequence: { invoice: 1, quote: 1 },
    clients: [],
    documents: [],
  }
  if (seed) addDemoRecords(workspace)
  return workspace
}

function requireValue(condition, field) {
  if (!condition) throw new Error(`Invalid ${field}.`)
}

function record(value, field) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), field)
  return value
}

function string(value, field, optional = false) {
  requireValue(typeof value === 'string' && (optional || value.trim().length > 0), field)
  return value
}

function number(value, field, minimum, maximum) {
  requireValue(Number.isFinite(value) && value >= minimum && value <= maximum, field)
  return value
}

function option(value, choices, field) {
  requireValue(choices.includes(value), field)
  return value
}

function date(value, field) {
  requireValue(typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value), field)
  const timestamp = new Date(`${value}T00:00:00Z`)
  requireValue(!Number.isNaN(timestamp.getTime()) && timestamp.toISOString().slice(0, 10) === value, field)
  return value
}

function list(value, field, parse) {
  requireValue(Array.isArray(value), field)
  const entries = value.map(parse)
  requireValue(new Set(entries.map(entry => entry.id)).size === entries.length, `${field} identifier`)
  return entries
}

function readSettings(value) {
  const settings = record(value, 'settings object')
  return {
    businessName: string(settings.businessName, 'business name', true),
    email: string(settings.email, 'business email', true),
    address: string(settings.address, 'business address', true),
    currency: option(settings.currency, CURRENCIES, 'workspace currency'),
    invoicePrefix: string(settings.invoicePrefix, 'invoice prefix'),
    quotePrefix: string(settings.quotePrefix, 'quote prefix'),
  }
}

function readClient(value) {
  const client = record(value, 'client')
  return {
    id: string(client.id, 'client ID'),
    name: string(client.name, 'client name'),
    contact: string(client.contact ?? '', 'client contact', true),
    email: string(client.email, 'client email', true),
    phone: string(client.phone ?? '', 'client phone', true),
    address: string(client.address, 'client address', true),
  }
}

function readItem(value, isDraft) {
  const item = record(value, 'line item')
  return {
    id: string(item.id, 'line item ID'),
    description: string(item.description, 'line item description', isDraft),
    quantity: number(item.quantity, 'quantity', Number.MIN_VALUE, MAX_LINE_VALUE),
    rate: number(item.rate, 'rate', 0, MAX_LINE_VALUE),
    discountRate: number(item.discountRate ?? 0, 'discount', 0, 100),
  }
}

function readPayment(value) {
  const payment = record(value, 'payment')
  const amount = number(payment.amount, 'payment amount', 0.01, Number.MAX_SAFE_INTEGER / 100)
  requireValue(amount === Number(cents(amount)) / 100, 'payment precision')
  return {
    id: string(payment.id, 'payment ID'), amount,
    date: date(payment.date, 'payment date'),
    method: string(payment.method, 'payment method', true),
    note: string(payment.note, 'payment note', true),
  }
}

function readDocument(value, workspace, clientIds) {
  const input = record(value, 'document')
  const type = option(input.type, ['invoice', 'quote'], 'document type')
  const stage = option(input.stage, type === 'invoice' ? ['draft', 'issued'] : ['draft', 'issued', 'accepted'], 'document stage')
  const isDraft = stage === 'draft'
  const document = {
    id: string(input.id, 'document ID'),
    number: string(input.number, 'document number'),
    type,
    label: option(input.label ?? labels[type][0], labels[type], 'document label'),
    currency: option(input.currency ?? workspace.settings.currency, CURRENCIES, 'document currency'),
    clientId: string(input.clientId, 'document client', isDraft),
    issueDate: date(input.issueDate, 'issue date'),
    dueDate: date(input.dueDate, 'due date'),
    items: list(input.items, 'line item list', item => readItem(item, isDraft)),
    taxRate: number(input.taxRate, 'tax rate', 0, 100),
    notes: string(input.notes, 'document notes', true),
    payments: list(input.payments, 'payment list', readPayment),
    stage,
  }
  requireValue(document.clientId === '' || clientIds.has(document.clientId), 'document client reference')
  requireValue(document.dueDate >= document.issueDate, 'document date range')
  requireValue(document.items.length > 0, 'empty line item list')
  requireValue((type === 'invoice' && !isDraft) || document.payments.length === 0, 'payment record')
  const { total, paid } = documentTotals(document)
  requireValue(isDraft || total > 0, 'issued document total')
  requireValue(Number.isSafeInteger(Number(cents(total))) && paid <= total, 'document payment balance')
  return document
}

function readSequence(value, workspace) {
  const sequence = value === undefined ? workspace.sequence : record(value, 'document sequence')
  const readCounter = type => {
    const counter = sequence[type]
    requireValue(Number.isSafeInteger(counter) && counter >= 1 && counter < Number.MAX_SAFE_INTEGER, 'document counter')
    return counter
  }
  return { invoice: readCounter('invoice'), quote: readCounter('quote') }
}

export function readBackup(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Choose a valid Duefolio JSON backup.')
  }
  return readWorkspace(data)
}

function readWorkspace(data) {
  requireValue(data?.version === VERSION, 'workspace version')
  const workspace = createWorkspace(false)
  workspace.settings = readSettings(data.settings)
  workspace.clients = list(data.clients, 'client list', readClient)
  const clientIds = new Set(workspace.clients.map(client => client.id))
  workspace.documents = list(data.documents, 'document list', document => readDocument(document, workspace, clientIds))
  requireValue(new Set(workspace.documents.map(document => document.number.toLowerCase())).size === workspace.documents.length, 'duplicate document number')
  workspace.sequence = readSequence(data.sequence, workspace)
  return workspace
}

function findPreviousWorkspace(storage) {
  let workspace
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key === STORAGE_KEY || !key?.endsWith(`.workspace.v${VERSION}`)) continue
    let candidate
    try {
      const data = JSON.parse(storage.getItem(key))
      if (!data || !Object.hasOwn(data, 'sequence')) continue
      candidate = readWorkspace(data)
    } catch {
      continue
    }
    if (workspace) return undefined
    workspace = candidate
  }
  return workspace
}

export function loadWorkspace(fallback) {
  const storage = globalThis.localStorage
  const stored = storage.getItem(STORAGE_KEY)
  if (stored !== null) return readBackup(stored)
  if (fallback) return fallback
  const workspace = findPreviousWorkspace(storage) ?? createWorkspace()
  saveWorkspace(workspace)
  return workspace
}

export function saveWorkspace(workspace) {
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace))
}

function csvCell(value) {
  let text = String(value ?? '')
  if (typeof value === 'string' && /^[\s]*[=+\-@\t\r\n]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function toInvoiceCsv(workspace) {
  const clients = new Map(workspace.clients.map(client => [client.id, client.name]))
  const rows = [[
    'Document number', 'Type', 'Client', 'Issue date', 'Due date', 'Status', 'Currency', 'Subtotal', 'Tax', 'Total', 'Paid', 'Balance',
  ]]
  for (const document of workspace.documents) {
    const { subtotal, tax, total, paid, balance } = documentTotals(document)
    rows.push([
      document.number, document.label ?? labels[document.type][0], clients.get(document.clientId),
      document.issueDate, document.dueDate, documentStatus(document), document.currency,
      subtotal.toFixed(2), tax.toFixed(2), total.toFixed(2), paid.toFixed(2), balance.toFixed(2),
    ])
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}
