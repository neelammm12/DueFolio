import React, { useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, Bell, CalendarDays, Check, Copy, FileText, Pencil, Plus, Printer, ReceiptText, Trash2,
} from 'lucide-react'
import {
  CURRENCIES, documentStatus, documentTotals, lineTotal, money, newLineItem, newPayment, statusLabel, today,
} from './workspace-data.js'
import { ConfirmAction } from './WorkspaceDialog.jsx'
import './document-views.css'

const labels = {
  invoice: ['Invoice', 'Bill'],
  quote: ['Quote', 'Estimate'],
}

const paymentMethods = ['Bank transfer', 'UPI', 'Cash', 'Card', 'Cheque', 'Other']

function documentLabel(document) {
  return document.label || labels[document.type][0]
}

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00`))
}

function getIssuingError(document) {
  if (!document.clientId) return 'Select a client before issuing this document.'
  if (document.items.some(item => !item.description.trim())) {
    return 'Add a description for each line item before issuing this document.'
  }
  if (documentTotals(document).total <= 0) return 'The document total must be greater than zero.'
  return ''
}

function MoneySummary({ document, showPayments = false }) {
  const { subtotal, tax, total, paid, balance } = documentTotals(document)
  const format = value => money(value, document.currency)

  return (
    <dl className="document-summary">
      <div><dt>Subtotal</dt><dd>{format(subtotal)}</dd></div>
      <div><dt>Tax ({Number(document.taxRate)}%)</dt><dd>{format(tax)}</dd></div>
      <div className="document-summary-total"><dt>Total</dt><dd>{format(total)}</dd></div>
      {showPayments && paid > 0 && (
        <>
          <div><dt>Payments received</dt><dd>{format(paid)}</dd></div>
          <div className="document-summary-balance"><dt>Balance due</dt><dd>{format(balance)}</dd></div>
        </>
      )}
    </dl>
  )
}

function DocumentBack({ children, onClick }) {
  return (
    <button className="document-back" type="button" onClick={onClick}>
      <ArrowLeft size={16} aria-hidden="true" /> {children}
    </button>
  )
}

export function DocumentEditor({
  document, clients, settings, onSave, onCancel, onManageClients, isNew = false,
}) {
  const original = useRef(document)
  const [draft, setDraft] = useState(document)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const hasPayments = document.payments.length > 0
  const isQuote = document.type === 'quote'
  const label = documentLabel(draft)

  function setField(field, value) {
    setDraft(current => ({ ...current, [field]: value }))
  }

  function setItem(id, field, value) {
    setDraft(current => ({
      ...current,
      items: current.items.map(item => item.id === id ? { ...item, [field]: value } : item),
    }))
  }

  function removeItem(id) {
    setDraft(current => ({ ...current, items: current.items.filter(item => item.id !== id) }))
  }

  function manageClients() {
    if (draft === original.current) onManageClients()
    else setConfirmDiscard(true)
  }

  async function submit(event) {
    event.preventDefault()
    const record = {
      ...draft,
      taxRate: Number(draft.taxRate),
      notes: draft.notes.trim(),
      items: draft.items.map(item => ({
        ...item,
        description: item.description.trim(),
        quantity: Number(item.quantity),
        rate: Number(item.rate),
        discountRate: Number(item.discountRate || 0),
      })),
    }
    if (record.dueDate < record.issueDate) {
      setError(isQuote ? 'The expiry date must be on or after the issue date.' : 'The due date must be on or after the issue date.')
      return
    }
    if (record.items.some(item => item.quantity <= 0)) {
      setError('Enter a quantity greater than zero for each line item.')
      return
    }
    if (record.stage !== 'draft') {
      const issueError = getIssuingError(record)
      if (issueError) {
        setError(issueError)
        return
      }
    }
    const { total, paid } = documentTotals(record)
    if (paid > total) {
      setError('The total must cover the payments already recorded.')
      return
    }
    setError('')
    setSaving(true)
    try { await onSave(record, original.current) } finally { setSaving(false) }
  }

  return (
    <div className="document-view">
      <DocumentBack onClick={onCancel}>{isNew ? (isQuote ? 'Back to quotes' : 'Back to invoices') : `Back to ${document.number}`}</DocumentBack>
      <header className="document-page-header">
        <div>
          <h1>{isNew ? 'New' : 'Edit'} {label.toLowerCase()}</h1>
          <p className="document-reference">{document.number}</p>
        </div>
        <div className="document-actions">
          <button className="button button-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
          <button className="button button-primary" form="document-editor" type="submit" disabled={saving}>
            <Check size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'Save ' + label.toLowerCase()}
          </button>
        </div>
      </header>

      <form id="document-editor" className="document-editor" onSubmit={submit} onChange={() => setError('')}>
        {error && <div className="document-error" role="alert">{error}</div>}
        <section className="document-panel" aria-labelledby="document-settings-title">
          <h2 id="document-settings-title">{label} details</h2>
          <div className="document-field-grid">
            <label className="document-field">
              <span>Client</span>
              <select value={draft.clientId} onChange={event => setField('clientId', event.target.value)} required={draft.stage !== 'draft'}>
                <option value="">Select a client</option>
                {clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </label>
            <label className="document-field">
              <span>Document style</span>
              <select value={label} onChange={event => setField('label', event.target.value)}>
                {labels[draft.type].map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="document-field">
              <span>Issue date</span>
              <input type="date" value={draft.issueDate} onChange={event => setField('issueDate', event.target.value)} required />
            </label>
            <label className="document-field">
              <span>{isQuote ? 'Valid until' : 'Due date'}</span>
              <input type="date" min={draft.issueDate} value={draft.dueDate} onChange={event => setField('dueDate', event.target.value)} required />
            </label>
            <label className="document-field">
              <span>Currency</span>
              <select value={draft.currency || settings.currency} onChange={event => setField('currency', event.target.value)} disabled={hasPayments}>
                {CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}
              </select>
            </label>
            <label className="document-field">
              <span>Stage</span>
              <select value={draft.stage} onChange={event => setField('stage', event.target.value)}>
                {!hasPayments && <option value="draft">Draft</option>}
                <option value="issued">Issued</option>
                {isQuote && <option value="accepted">Accepted</option>}
              </select>
            </label>
          </div>
          {!clients.length && onManageClients && (
            <p className="document-field-hint">
              Save a draft now, or <button className="document-link" type="button" onClick={manageClients}>add a client</button> before issuing.
            </p>
          )}
        </section>

        <section className="document-panel" aria-labelledby="document-items-title">
          <h2 id="document-items-title">Line items</h2>
          <div className="document-edit-items">
            <div className="document-edit-row document-edit-heading" aria-hidden="true">
              <span>Description</span><span>Qty</span><span>Rate</span><span>Discount %</span><span>Amount</span><span />
            </div>
            {draft.items.map((item, index) => (
              <div className="document-edit-row" key={item.id}>
                <label className="document-item-field document-item-description">
                  <span>Description<span className="document-visually-hidden"> for line {index + 1}</span></span>
                  <input value={item.description} placeholder="e.g. Design services" maxLength={240} onChange={event => setItem(item.id, 'description', event.target.value)} required={draft.stage !== 'draft'} />
                </label>
                <label className="document-item-field">
                  <span>Quantity<span className="document-visually-hidden"> for line {index + 1}</span></span>
                  <input type="number" min="0" max="1000000" step="any" value={item.quantity} onChange={event => setItem(item.id, 'quantity', event.target.value)} required />
                </label>
                <label className="document-item-field">
                  <span>Rate<span className="document-visually-hidden"> for line {index + 1}</span></span>
                  <input type="number" min="0" max="1000000" step="any" value={item.rate} onChange={event => setItem(item.id, 'rate', event.target.value)} required />
                </label>
                <label className="document-item-field">
                  <span>Discount %<span className="document-visually-hidden"> for line {index + 1}</span></span>
                  <input type="number" min="0" max="100" step="any" value={item.discountRate ?? 0} onChange={event => setItem(item.id, 'discountRate', event.target.value)} />
                </label>
                <output className="document-item-amount">{money(lineTotal(item), draft.currency)}</output>
                <button className="document-icon-button" type="button" onClick={() => removeItem(item.id)} disabled={draft.items.length === 1} aria-label={`Remove line ${index + 1}`}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <button className="button button-secondary document-add-line" type="button" onClick={() => setField('items', [...draft.items, newLineItem()])}>
            <Plus size={16} aria-hidden="true" /> Add line item
          </button>
        </section>

        <section className="document-panel document-editor-bottom" aria-label="Notes and totals">
          <label className="document-field">
            <span>Notes</span>
            <textarea rows={4} maxLength={4000} placeholder={isQuote ? 'Add project scope or terms' : 'Add payment instructions or terms'} value={draft.notes} onChange={event => setField('notes', event.target.value)} />
          </label>
          <div>
            <label className="document-field document-tax-field">
              <span>Tax rate (%)</span>
              <input type="number" min="0" max="100" step="any" value={draft.taxRate} onChange={event => setField('taxRate', event.target.value)} />
            </label>
            <MoneySummary document={draft} showPayments={!isQuote} />
          </div>
        </section>
      </form>
      {confirmDiscard && <ConfirmAction
        action={{ title: 'Discard changes?', description: 'Unsaved changes to this document will be lost when you open the client directory.', label: 'Discard changes' }}
        onDismiss={() => setConfirmDiscard(false)}
        onConfirm={onManageClients}
      />}
    </div>
  )
}

function DocumentAddress({ title, name, email, address }) {
  return (
    <div className="document-address">
      <p className="document-kicker">{title}</p>
      <strong>{name}</strong>
      {address && <div>{address}</div>}
      {email && <div>{email}</div>}
    </div>
  )
}

function DocumentPaper({ document, client, settings, printArea }) {
  const isQuote = document.type === 'quote'
  const businessName = settings.businessName || 'Your business'
  const showDiscount = document.items.some(item => item.discountRate > 0)

  return (
    <article className="document-paper" ref={printArea} aria-label={`${documentLabel(document)} ${document.number}`}>
      <div className="document-paper-header">
        <div className="document-business">
          <div className="document-business-icon" aria-hidden="true"><FileText size={21} strokeWidth={1.7} /></div>
          <strong>{businessName}</strong>
        </div>
        <div>
          <h2 className="document-paper-type"><span className="document-standard-heading">{documentLabel(document)}</span><span className="document-receipt-heading">Receipt</span></h2>
          <span className="document-paper-number">{document.number}{document.stage === 'draft' && ' · Draft'}</span>
        </div>
      </div>
      <div className="document-paper-meta">
        <DocumentAddress title="From" name={businessName} email={settings.email} address={settings.address} />
        <DocumentAddress title={isQuote ? 'Prepared for' : 'Bill to'} name={client?.name || 'No client selected'} email={client?.email} address={client?.address} />
        <dl className="document-paper-dates">
          <div><dt className="document-kicker">Issued</dt><dd>{formatDate(document.issueDate)}</dd></div>
          <div><dt className="document-kicker">{isQuote ? 'Valid until' : 'Due date'}</dt><dd>{formatDate(document.dueDate)}</dd></div>
        </dl>
      </div>
      <div className="document-table-wrap">
        <table className="document-table">
          <thead>
            <tr>
              <th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Rate</th>
              {showDiscount && <th scope="col">Disc.</th>}
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {document.items.map(item => (
              <tr key={item.id}>
                <td>{item.description || 'Untitled item'}</td>
                <td>{item.quantity}</td>
                <td>{money(item.rate, document.currency)}</td>
                {showDiscount && <td>{item.discountRate || 0}%</td>}
                <td>{money(lineTotal(item), document.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="document-paper-totals"><MoneySummary document={document} showPayments={!isQuote} /></div>
      {document.notes && (
        <div className="document-notes">
          <p className="document-kicker">Notes</p>
          <p>{document.notes}</p>
        </div>
      )}
      {document.payments.length > 0 && (
        <div className="document-receipt-payments">
          <p className="document-kicker">Payments received</p>
          <ul>
            {document.payments.map(payment => (
              <li key={payment.id}>
                <span>{formatDate(payment.date)} · {payment.method || 'Recorded payment'}</span>
                <strong>{money(payment.amount, document.currency)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  )
}

function PaymentForm({ document, onSubmit, onCancel }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const { balance } = documentTotals(document)

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const amount = Number(fields.get('amount'))
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      setError('Enter an amount up to the remaining balance.')
      return
    }
    setSaving(true)
    try {
      await onSubmit(newPayment(amount, fields.get('date'), fields.get('method'), fields.get('note').trim()))
    } finally { setSaving(false) }
  }

  return (
    <form className="document-payment-form" onSubmit={submit} onChange={() => setError('')}>
      {error && <div className="document-error" role="alert">{error}</div>}
      <label className="document-field">
        <span>Amount ({document.currency})</span>
        <input name="amount" type="number" min="0.01" max={balance} step="0.01" defaultValue={balance.toFixed(2)} required />
      </label>
      <label className="document-field">
        <span>Date received</span>
        <input name="date" type="date" defaultValue={today()} required />
      </label>
      <label className="document-field">
        <span>Method</span>
        <select name="method">{paymentMethods.map(method => <option key={method}>{method}</option>)}</select>
      </label>
      <label className="document-field">
        <span>Note (optional)</span>
        <input name="note" maxLength={240} placeholder="e.g. Bank reference" />
      </label>
      <div className="document-actions">
        <button className="button button-secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save payment'}</button>
      </div>
    </form>
  )
}

function PaymentHistory({ document, onAddPayment, onRemovePayment }) {
  const [showForm, setShowForm] = useState(false)
  const [paymentToRemove, setPaymentToRemove] = useState(null)
  const { balance } = documentTotals(document)
  const payments = [...document.payments].sort((first, second) => second.date.localeCompare(first.date))

  return (
    <section className="document-panel document-side-panel" aria-labelledby="document-payments-title">
      <div className="document-side-heading">
        <h2 id="document-payments-title">Payments</h2>
        <span className="document-payment-count">{payments.length}</span>
      </div>
      {payments.length === 0 && <p className="document-field-hint">No payments recorded.</p>}
      {payments.length > 0 && (
        <ul className="document-payment-history">
          {payments.map(payment => (
            <li key={payment.id}>
              <div>
                <strong>{money(payment.amount, document.currency)}</strong>
                <span>{formatDate(payment.date)}{payment.method && ` · ${payment.method}`}</span>
                {payment.note && <span>{payment.note}</span>}
              </div>
              {onRemovePayment && (
                <button className="document-icon-button" type="button" onClick={() => setPaymentToRemove(payment)} aria-label={`Remove payment of ${money(payment.amount, document.currency)}`}>
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {showForm && (
        <PaymentForm
          document={document}
          onSubmit={async payment => {
            if (await onAddPayment(payment) !== false) setShowForm(false)
          }}
          onCancel={() => setShowForm(false)}
        />
      )}
      {!showForm && balance > 0 && document.stage !== 'draft' && onAddPayment && (
        <button className="button button-secondary document-record-button" type="button" onClick={() => setShowForm(true)}>
          <Plus size={16} aria-hidden="true" /> Record payment
        </button>
      )}
      {paymentToRemove && <ConfirmAction
        action={{ title: 'Remove payment?', description: `Remove the ${money(paymentToRemove.amount, document.currency)} payment from ${document.number}.`, label: 'Remove payment' }}
        onDismiss={() => setPaymentToRemove(null)}
        onConfirm={async () => {
          if (await onRemovePayment(paymentToRemove.id) === false) throw new Error('The payment could not be removed. Try again.')
          setPaymentToRemove(null)
        }}
      />}
    </section>
  )
}

export function DocumentDetail({
  document, client, settings, onBack, onEdit, onDuplicate, onConvert, onDelete,
  onIssue, onAccept, onAddPayment, onRemovePayment,
}) {
  const printArea = useRef(null)
  const [error, setError] = useState('')
  const [reminderFeedback, setReminderFeedback] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const label = documentLabel(document)
  const isQuote = document.type === 'quote'
  const status = documentStatus(document)
  const { total, balance } = documentTotals(document)

  function print(kind = 'document') {
    printArea.current.dataset.printKind = kind
    window.print()
  }

  function issue() {
    const issueError = getIssuingError(document)
    if (issueError) {
      setError(issueError)
      return
    }
    setError('')
    onIssue()
  }

  async function copyReminder() {
    const greeting = client?.contact || client?.name
    const message = [
      greeting ? 'Hello ' + greeting + ',' : 'Hello,',
      'A quick reminder about invoice ' + document.number + '. The remaining balance is ' + money(balance, document.currency) + ', due ' + formatDate(document.dueDate) + '.',
      'Please let me know if you need another copy of the invoice or have any questions.',
      'Thank you' + (settings.businessName ? ',\n' + settings.businessName : '.'),
    ].join('\n\n')
    try {
      await navigator.clipboard.writeText(message)
      setReminderFeedback('Reminder copied. Paste it into your message to the client.')
    } catch { setReminderFeedback('Could not access your clipboard.') }
  }

  return (
    <div className="document-view">
      <div data-print-hide>
        <DocumentBack onClick={onBack}>{isQuote ? 'Back to quotes' : 'Back to invoices'}</DocumentBack>
        <header className="document-page-header">
          <div>
            <div className="document-heading-inline">
              <h1>{document.number}</h1>
              <span className={`status-pill status-${status.toLowerCase()}`}><i aria-hidden="true" />{statusLabel(status)}</span>
            </div>
            <p>{label}{client && ` for ${client.name}`}</p>
          </div>
          <div className="document-actions">
            <button className="button button-secondary" type="button" onClick={onEdit}><Pencil size={16} aria-hidden="true" /> Edit</button>
            <button className="button button-primary" type="button" onClick={() => print()}><Printer size={16} aria-hidden="true" /> Print / PDF</button>
          </div>
        </header>
      </div>

      <div className="document-detail-grid">
        <DocumentPaper document={document} client={client} settings={settings} printArea={printArea} />
        <aside className="document-sidebar" data-print-hide>
          <section className="document-panel document-side-panel document-amount-panel" aria-labelledby="document-amount-title">
            <h2 id="document-amount-title">{isQuote ? 'Quote total' : 'Balance due'}</h2>
            <p>{money(isQuote ? total : balance, document.currency)}</p>
            <span><CalendarDays size={15} aria-hidden="true" /> {isQuote ? 'Valid until' : 'Due'} {formatDate(document.dueDate)}</span>
            {document.stage === 'draft' && onIssue && (
              <button className="button button-primary document-record-button" type="button" onClick={issue}>
                <Check size={16} aria-hidden="true" /> Mark as issued
              </button>
            )}
            {error && <div className="document-error" role="alert">{error}</div>}
          </section>
          {!isQuote && <PaymentHistory document={document} onAddPayment={onAddPayment} onRemovePayment={onRemovePayment} />}
          <section className="document-panel document-side-panel" aria-labelledby="document-actions-title">
            <h2 id="document-actions-title">Actions</h2>
            <div className="document-side-actions">
              {isQuote && document.stage === 'issued' && onAccept && (
                <button type="button" onClick={onAccept}><Check size={16} aria-hidden="true" /> Mark as accepted</button>
              )}
              {isQuote && onConvert && (
                <button type="button" onClick={onConvert}><ArrowRight size={16} aria-hidden="true" /> Create invoice</button>
              )}
              {!isQuote && status === 'Paid' && document.payments.length > 0 && (
                <button type="button" onClick={() => print('receipt')}><ReceiptText size={16} aria-hidden="true" /> Print receipt</button>
              )}
              {!isQuote && document.stage !== 'draft' && balance > 0 && <button type="button" onClick={copyReminder}><Bell size={16} aria-hidden="true" /> Copy payment reminder</button>}
              {onDuplicate && <button type="button" onClick={onDuplicate}><Copy size={16} aria-hidden="true" /> Duplicate</button>}
              {onDelete && <button className="document-delete" type="button" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden="true" /> Delete {label.toLowerCase()}</button>}
            </div>
            {reminderFeedback && <p className="document-field-hint" role="status">{reminderFeedback}</p>}
          </section>
        </aside>
      </div>
      {confirmDelete && <ConfirmAction
        action={{ title: `Delete ${label.toLowerCase()}?`, description: `Delete ${document.number} and its payment records from this workspace.`, label: `Delete ${label.toLowerCase()}` }}
        onDismiss={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await onDelete()
          setConfirmDelete(false)
        }}
      />}
    </div>
  )
}
