import React, { useState } from 'react'
import {
  ArrowDownLeft, ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarDays,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FileText, Search, Wallet, X
} from 'lucide-react'
import { documentStatus, documentTotals, money, statusLabel, today } from './workspace-data.js'
import './overview.css'

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'short' })
const periodFormat = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' })
const axisFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const defaultHref = path => '#/' + path
const isOpen = status => ['Unpaid', 'Partial', 'Overdue'].includes(status)
const plural = (number, noun) => number + ' ' + noun + (number === 1 ? '' : 's')
const dateLabel = date => date ? dayFormat.format(new Date(date + 'T12:00:00')) : '—'
const daysBetween = (first, second) => (Date.parse(second) - Date.parse(first)) / 86_400_000
const dueSoon = (row, asOf) => isOpen(row.status) && row.entry.dueDate >= asOf && daysBetween(asOf, row.entry.dueDate) <= 14
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0)
const ageBuckets = [
  { label: 'Not yet overdue', key: 'current' },
  { label: '1–30 days overdue', key: 'early' },
  { label: '31–60 days overdue', key: 'middle' },
  { label: '61+ days overdue', key: 'late' }
]

function invoiceAge(row, asOf) {
  if (!isOpen(row.status)) return ''
  const days = daysBetween(row.entry.dueDate, asOf)
  if (days <= 0) return 'current'
  if (days <= 30) return 'early'
  if (days <= 60) return 'middle'
  return 'late'
}

function Status({ status }) {
  return <span className={'status-pill status-' + status.toLowerCase()}>
    <i />{statusLabel(status)}
  </span>
}

function InvoiceTable({ entries, href, onOpen, compact = false, quote = false }) {
  const showBalance = !compact && !quote
  return <div className="table-scroll" role="region" aria-label={quote ? 'Quotes table' : 'Invoices table'} tabIndex={0}>
    <table className={'ledger-table' + (compact ? ' compact-table' : '')}>
      <thead><tr>
        <th scope="col">{quote ? 'Quote' : 'Invoice'}</th>
        <th scope="col">Client</th>
        <th scope="col">{quote ? 'Valid until' : 'Due date'}</th>
        <th scope="col">Status</th>
        <th scope="col" className="numeric">Total</th>
        {showBalance && <th scope="col" className="numeric">Balance</th>}
        <th scope="col" className="table-action"><span className="sr-only">Actions</span></th>
      </tr></thead>
      <tbody>{entries.map(({ entry, client, status, total, balance }) =>
        <tr key={entry.id} onClick={event => { if (!event.target.closest('a')) onOpen(entry) }}>
          <td><a className="invoice-id" href={href('documents/' + entry.id)}>
            {!compact && <span className="row-icon"><FileText size={15} /></span>}{entry.number}
          </a></td>
          <td><span className="client-cell">{client || '—'}</span></td>
          <td className="due-cell">{dateLabel(entry.dueDate)}</td>
          <td><Status status={status} /></td>
          <td className="numeric invoice-total">{money(total, entry.currency)}</td>
          {showBalance && <td className="numeric">{status === 'Draft' ? '—' : money(balance, entry.currency)}</td>}
          <td className="table-action"><ChevronRight size={16} aria-hidden="true" /></td>
        </tr>
      )}</tbody>
    </table>
  </div>
}

function getEntries(workspace, type, asOf) {
  const clients = new Map(workspace.clients.map(client => [client.id, client.name]))
  return workspace.documents.filter(entry => entry.type === type).map(entry => ({
    entry, client: clients.get(entry.clientId), status: documentStatus(entry, asOf), ...documentTotals(entry)
  })).sort((a, b) => b.entry.issueDate.localeCompare(a.entry.issueDate) || b.entry.number.localeCompare(a.entry.number, undefined, { numeric: true }))
}

function getPayments(entries, asOf) {
  return entries.flatMap(({ entry, client }) => entry.payments
    .filter(payment => payment.date <= asOf)
    .map(payment => ({ ...payment, entry, client })))
    .sort((a, b) => b.date.localeCompare(a.date))
}

function getMonths(entries, payments, count, asOf) {
  const now = new Date(asOf + 'T12:00:00')
  const months = Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - count + index + 1, 1)
    const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
    return { label: monthFormat.format(date), fullLabel: periodFormat.format(date), key, billed: 0, collected: 0, invoices: 0, payments: 0 }
  })
  const byKey = new Map(months.map(month => [month.key, month]))
  entries.forEach(({ entry, total }) => {
    const month = byKey.get(entry.issueDate.slice(0, 7))
    if (month && entry.issueDate <= asOf) {
      month.billed += total
      month.invoices += 1
    }
  })
  payments.forEach(payment => {
    const month = byKey.get(payment.date.slice(0, 7))
    if (month) {
      month.collected += payment.amount
      month.payments += 1
    }
  })
  return months
}

function reportDownload(months, currency) {
  const rows = ['Month,Currency,Invoiced,Collected,Invoices,Payments', ...months.map(month =>
    [month.key, currency, month.billed.toFixed(2), month.collected.toFixed(2), month.invoices, month.payments].join(',')
  )]
  const url = URL.createObjectURL(new Blob([rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'duefolio-collections-' + currency.toLowerCase() + '-' + months.at(-1).key + '.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function ReportControls({ months, period, setPeriod, currencies, currency, setCurrency }) {
  return <div className="panel df-report-controls">
    <div className="df-report-period">
      <span className="df-report-calendar"><CalendarDays size={16} aria-hidden="true" /></span>
      <div><strong>Reporting period</strong><p>{months[0].fullLabel} – {months.at(-1).fullLabel}</p></div>
    </div>
    <div className="df-report-actions">
      <div className="df-report-select">
        <select aria-label="Reporting period" value={period} onChange={event => setPeriod(Number(event.target.value))}>
          <option value="3">Last 3 months</option>
          <option value="6">Last 6 months</option>
          <option value="12">Last 12 months</option>
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </div>
      <div className="df-report-select">
        <select aria-label="Dashboard currency" value={currency} onChange={event => setCurrency(event.target.value)}>
          {currencies.map(code => <option key={code}>{code}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </div>
      <button className="button button-secondary df-report-export" type="button" onClick={() => reportDownload(months, currency)}>
        <ArrowDownToLine size={16} aria-hidden="true" /> <span>Download report</span>
      </button>
    </div>
  </div>
}

function Metric({ icon: Icon, label, value, hint, tone = '', action }) {
  return <article className={'panel df-metric ' + tone}>
    <div className="df-metric-head">
      <span className="df-metric-icon"><Icon size={17} strokeWidth={1.85} aria-hidden="true" /></span>
      {action && <a className="df-metric-link" href={action.href} aria-label={action.label}>
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>}
    </div>
    <h3>{label}</h3>
    <strong>{value}</strong>
    <p>{hint}</p>
  </article>
}

function CollectionsChart({ months, currency }) {
  const [selectedKey, setSelectedKey] = useState('')
  const selected = months.find(month => month.key === selectedKey) || months.at(-1)
  const peak = Math.max(1, ...months.flatMap(month => [month.billed, month.collected]))
  const step = 10 ** Math.floor(Math.log10(peak)) / 2
  const limit = Math.ceil(peak / (step * 4)) * step * 4
  const ticks = [limit, limit * .75, limit * .5, limit * .25, 0]
  const hasData = months.some(month => month.invoices || month.payments)

  return <section className="panel df-chart">
    <header className="df-panel-heading">
      <div><h2>Billing &amp; collections</h2><p>Issued invoices and recorded payments by month</p></div>
    </header>
    <div className="df-chart-summary" aria-live="polite">
      <span className="df-chart-month">{selected.fullLabel}</span>
      <span className="df-chart-summary-item"><i className="df-billed" aria-hidden="true" /><span>Invoiced</span><strong>{money(selected.billed, currency)}</strong></span>
      <span className="df-chart-summary-item"><i className="df-collected" aria-hidden="true" /><span>Collected</span><strong>{money(selected.collected, currency)}</strong></span>
    </div>
    <div className="df-chart-scroll">
      <div className="df-chart-plot" style={{ '--months': months.length }} role="group" aria-label="Select a month to see invoiced and collected amounts">
        <div className="df-chart-axis" aria-hidden="true">{ticks.map(value => <span key={value}>{axisFormat.format(value)}</span>)}</div>
        <div className="df-chart-grid" aria-hidden="true" />
        {!hasData && <p className="df-chart-empty">No invoices or payments in this period</p>}
        {months.map((month, index) => <button
          className="df-chart-column" type="button" key={month.key} aria-pressed={selected.key === month.key}
          aria-label={month.fullLabel + ', invoiced ' + money(month.billed, currency) + ', collected ' + money(month.collected, currency)}
          onClick={() => setSelectedKey(month.key)} style={{ gridColumn: index + 2, '--column-index': index }}
        >
          <span className="df-chart-bars" aria-hidden="true">
            <i className="df-billed" style={{ height: month.billed / limit * 100 + '%' }} />
            <i className="df-collected" style={{ height: month.collected / limit * 100 + '%' }} />
          </span>
          <span className="df-chart-label" aria-hidden="true">{month.label}</span>
        </button>)}
      </div>
    </div>
  </section>
}

function Receivables({ open, currency, asOf, href }) {
  const buckets = ageBuckets.map(bucket => ({
    ...bucket, balance: sum(open.filter(row => invoiceAge(row, asOf) === bucket.key), 'balance')
  }))
  const outstanding = sum(open, 'balance')
  const dueCount = open.filter(row => dueSoon(row, asOf)).length
  const link = href('invoices?status=Due+soon&currency=' + currency)

  return <section className="panel df-ageing">
    <header className="df-panel-heading">
      <div><h2>Receivables ageing</h2><p>Remaining balances by due date</p></div>
    </header>
    <div className="df-age-track" aria-hidden="true">
      {outstanding > 0 && buckets.map(bucket => <span
        className={'df-age-' + bucket.key} key={bucket.key}
        style={{ width: bucket.balance / outstanding * 100 + '%' }}
      />)}
    </div>
    <dl className="df-age-breakdown">
      {buckets.map(bucket => <div key={bucket.key}>
        <dt><a href={href('invoices?status=Open&currency=' + currency + '&age=' + bucket.key)}>
          <i className={'df-age-' + bucket.key} aria-hidden="true" />{bucket.label}
        </a></dt>
        <dd>{money(bucket.balance, currency)}</dd>
      </div>)}
    </dl>
    <a className="df-age-action" href={link}>
      <span><strong>{plural(dueCount, 'invoice')} due soon</strong><small>Due today or within 14 days</small></span>
      <ArrowUpRight size={17} aria-hidden="true" />
    </a>
  </section>
}

function PaymentsFeed({ payments, currency, href }) {
  return <section className="panel df-activity">
    <header className="df-panel-heading">
      <div><h2>Recent payments</h2><p>Latest payments recorded in {currency}</p></div>
    </header>
    {payments.length ? <ul className="df-payment-feed">{payments.slice(0, 4).map(payment =>
      <li key={payment.entry.id + '-' + payment.id}>
        <a href={href('documents/' + payment.entry.id)}>
          <span className="df-payment-icon"><ArrowDownLeft size={17} aria-hidden="true" /></span>
          <span className="df-payment-title"><strong>{payment.client || payment.entry.number}</strong><small>{payment.entry.number}{payment.method && ' · ' + payment.method}</small></span>
          <span className="df-payment-amount"><strong>{money(payment.amount, currency)}</strong><small>{dateLabel(payment.date)}</small></span>
        </a>
      </li>)}</ul> :
      <div className="small-empty"><span className="df-empty-icon"><Wallet size={20} aria-hidden="true" /></span><p>Recorded payments will appear here.</p></div>}
  </section>
}

export function Dashboard({ workspace, onOpen, href = defaultHref }) {
  const [selectedCurrency, setSelectedCurrency] = useState('')
  const [period, setPeriod] = useState(6)
  const asOf = today()
  const all = getEntries(workspace, 'invoice', asOf)
  const availableCurrencies = [...new Set([workspace.settings.currency, ...all.map(({ entry }) => entry.currency)])].sort()
  const currency = availableCurrencies.includes(selectedCurrency) ? selectedCurrency : workspace.settings.currency
  const invoices = all.filter(({ entry }) => entry.currency === currency)
  const issued = invoices.filter(({ status }) => status !== 'Draft')
  const open = issued.filter(({ status }) => isOpen(status))
  const overdue = open.filter(({ status }) => status === 'Overdue')
  const payments = getPayments(issued, asOf)
  const months = getMonths(issued, payments, period, asOf)
  const invoiceLink = status => href('invoices?status=' + status + '&currency=' + currency)

  return <div className="df-overview">
    <ReportControls
      months={months} period={period} setPeriod={setPeriod}
      currencies={availableCurrencies} currency={currency} setCurrency={setSelectedCurrency}
    />
    <section className="df-metrics" aria-label="Invoice totals">
      <Metric icon={Wallet} label="Outstanding" value={money(sum(open, 'balance'), currency)} hint={plural(open.length, 'open invoice')} tone="df-metric-primary" action={{ href: invoiceLink('Open'), label: 'Review open invoices' }} />
      <Metric icon={ArrowDownLeft} label="Collected" value={money(sum(months, 'collected'), currency)} hint={plural(sum(months, 'payments'), 'payment') + ' in this period'} tone="df-metric-green" />
      <Metric icon={FileText} label="Invoiced" value={money(sum(months, 'billed'), currency)} hint={plural(sum(months, 'invoices'), 'invoice') + ' issued in this period'} />
      <Metric icon={CircleAlert} label="Overdue" value={money(sum(overdue, 'balance'), currency)} hint={plural(overdue.length, 'past-due invoice')} tone="df-metric-red" action={{ href: invoiceLink('Overdue'), label: 'Review overdue invoices' }} />
    </section>
    <div className="df-dashboard-grid">
      <CollectionsChart months={months} currency={currency} />
      <Receivables open={open} currency={currency} asOf={asOf} href={href} />
      <section className="panel df-activity">
        <header className="df-panel-heading">
          <div><h2>Recent invoices</h2><p>Latest documents in {currency}</p></div>
          <a className="text-action" href={invoiceLink('All')}>View invoices <ArrowRight size={15} aria-hidden="true" /></a>
        </header>
        {invoices.length ? <InvoiceTable entries={invoices.slice(0, 5)} href={href} onOpen={onOpen} compact /> :
          <div className="small-empty"><span className="df-empty-icon"><FileText size={20} aria-hidden="true" /></span><p>No invoices in {currency} yet.</p><a href={href('new/invoice')}>Create an invoice</a></div>}
      </section>
      <PaymentsFeed payments={payments} currency={currency} href={href} />
    </div>
  </div>
}

const invoiceFilters = ['All', 'Open', 'Due soon', 'Overdue', 'Paid', 'Draft']
const quoteFilters = ['All', 'Quote', 'Accepted', 'Draft']
const pageSize = 12

export function DocumentsList({ workspace, type, initialStatus, initialCurrency, initialAge, href = defaultHref, onOpen, onExport }) {
  const quote = type === 'quote'
  const filters = quote ? quoteFilters : invoiceFilters
  const [status, setStatus] = useState(filters.includes(initialStatus) ? initialStatus : 'All')
  const [search, setSearch] = useState('')
  const [currency, setCurrency] = useState(initialCurrency || 'All')
  const [age, setAge] = useState(quote ? '' : ageBuckets.find(bucket => bucket.key === initialAge)?.key || '')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const asOf = today()
  const all = getEntries(workspace, type, asOf)
  const currencies = [...new Set(all.map(row => row.entry.currency))].sort()
  const needle = search.toLowerCase().trim()
  const entries = all.filter(row => {
    if (currency !== 'All' && currency !== row.entry.currency) return false
    if (age && invoiceAge(row, asOf) !== age) return false
    if (![row.entry.number, row.client || '', row.entry.label || ''].some(value => value.toLowerCase().includes(needle))) return false
    if (status === 'All') return true
    if (status === 'Open') return isOpen(row.status)
    if (status === 'Due soon') return dueSoon(row, asOf)
    return status === row.status
  })
  if (sort === 'oldest') entries.reverse()
  if (sort === 'due') entries.sort((a, b) => (a.entry.dueDate || '9999').localeCompare(b.entry.dueDate || '9999'))
  const pageCount = Math.ceil(entries.length / pageSize)
  const currentPage = Math.min(page, Math.max(0, pageCount - 1))
  const first = currentPage * pageSize
  const visible = entries.slice(first, first + pageSize)

  function clearFilters() {
    setStatus('All')
    setSearch('')
    setCurrency('All')
    setAge('')
    setPage(0)
  }

  return <section className="panel document-list df-document-list">
    <div className="list-controls">
      <div className="filter-group" role="group" aria-label="Filter by status">
        {filters.map(filter => <button key={filter} type="button"
          className={'filter-button' + (filter === status ? ' filter-active' : '')}
          aria-pressed={filter === status} onClick={() => { setStatus(filter); setAge(''); setPage(0) }}>
          {filter === 'Quote' ? 'Issued' : filter}
        </button>)}
      </div>
      <div className="list-tools">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="sr-only">Search {type}s</span>
          <input type="search" placeholder={'Search ' + type + 's'} value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} />
        </label>
        {(currencies.length > 1 || currency !== 'All') && <select className="list-currency" aria-label="Filter by currency" value={currency} onChange={event => { setCurrency(event.target.value); setPage(0) }}>
          <option value="All">All currencies</option>
          {[...new Set([...currencies, ...(currency === 'All' ? [] : [currency])])].sort().map(code => <option key={code}>{code}</option>)}
        </select>}
        <select className="list-currency" aria-label="Sort documents" value={sort} onChange={event => { setSort(event.target.value); setPage(0) }}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="due">{quote ? 'Expiry date' : 'Due date'}</option>
        </select>
        <button className="button button-secondary" type="button" disabled={!entries.length} onClick={() => onExport(entries.map(row => row.entry.id))}>
          <ArrowDownToLine size={17} aria-hidden="true" /> Export CSV
        </button>
      </div>
    </div>
    {age && <div className="df-age-filter">
      <button type="button" onClick={() => { setAge(''); setPage(0) }} aria-label="Clear ageing filter">
        {ageBuckets.find(bucket => bucket.key === age).label} <X size={13} aria-hidden="true" />
      </button>
    </div>}
    {entries.length ? <InvoiceTable entries={visible} quote={quote} href={href} onOpen={onOpen} /> :
      <div className="empty-panel"><span className="df-empty-icon"><FileText size={22} aria-hidden="true" /></span>
        <h2>{all.length ? 'No matching ' + type + 's' : 'No ' + type + 's yet'}</h2>
        <p>{all.length ? 'Try a different search or filter.' : 'Create your first ' + type + ' to get started.'}</p>
        {all.length
          ? <button type="button" className="button button-secondary" onClick={clearFilters}>Clear filters</button>
          : <a className="button button-primary" href={href('new/' + type)}>New {type}</a>}
      </div>}
    <footer className="list-footer df-list-footer">
      <span>{pageCount > 1 ? (first + 1) + '–' + (first + visible.length) + ' of ' : ''}{plural(entries.length, type)}{entries.length !== all.length && ' · ' + plural(all.length, type) + ' total'}</span>
      {pageCount > 1 && <div className="df-pagination" aria-label="Pagination">
        <button type="button" className="button button-secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span>Page {currentPage + 1} of {pageCount}</span>
        <button type="button" className="button button-secondary" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>}
    </footer>
  </section>
}
