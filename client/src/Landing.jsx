import React, { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, FileText,
  LayoutDashboard, LockKeyhole, Menu, ReceiptText, UsersRound, X
} from 'lucide-react'
import ThemeToggle from './ThemeToggle.jsx'
import './landing.css'

const sampleInvoices = [
  { client: 'Fieldwork Studio', number: 'INV-1048', initials: 'FS', status: 'Paid', amount: '$2,400.00' },
  { client: 'Morrow Supply', number: 'INV-1047', initials: 'MS', status: 'Due soon', amount: '$1,850.00' },
  { client: 'Northline Press', number: 'INV-1046', initials: 'NP', status: 'Overdue', amount: '$960.00' }
]

const productFeatures = [
  {
    title: 'Quotes and invoices', icon: FileText,
    description: 'Prepare a quote, turn it into an invoice, and save it as a PDF to share.'
  },
  {
    title: 'Client records', icon: UsersRound,
    description: 'Keep billing contacts and addresses together. Select a saved client to fill in the next document.'
  },
  {
    title: 'Receivables and cash flow', icon: BarChart3,
    description: 'See what clients owe, what has been paid, and which invoices need a follow-up.'
  },
  {
    title: 'Portable records', icon: ArrowDownToLine,
    description: 'Export invoices to CSV for your books and download a complete JSON backup of your workspace.'
  }
]

const workflowSteps = [
  { title: 'Add a client and your line items', description: 'Set the quantity, rate, discount, and tax. Review the total before you issue the document.' },
  { title: 'Share the document', description: 'Save a PDF and send it to your client by email or through your usual messaging app.' },
  { title: 'Record what came in', description: 'Log a partial or full payment to update the invoice balance. Print a receipt once it is paid in full.' }
]

const questions = [
  { title: 'Can I try Duefolio before signing up?', answer: 'Yes. The demo opens a workspace with sample clients and invoices. Use it to explore the invoice editor, reports, and exports.' },
  { title: 'Does Duefolio process payments?', answer: 'You can record payments collected by bank transfer, cash, or another method. Duefolio tracks the amount and remaining balance.' },
  { title: 'Do I need a paid service to run it?', answer: 'Duefolio is self-hosted and works with its own account system. You can run it locally and use it without a third-party sign-in or payment provider.' }
]

const navigation = [
  ['Features', 'due-landing-product'],
  ['How it works', 'due-landing-workflow'],
  ['FAQ', 'due-landing-faq']
]

function scrollToSection(id) {
  const section = document.getElementById(id)
  if (!section) return
  section.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  section.focus({ preventScroll: true })
}

function LandingBrand() {
  return <button className="due-landing-brand" type="button" onClick={() => scrollToSection('due-landing-top')}>
    <img className="brand-mark" src={import.meta.env.BASE_URL + 'duefolio.svg'} width="36" height="36" alt="" />
    Duefolio
  </button>
}

function LandingHeader({ openPrimary, onLogin, signedIn }) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const trigger = useRef(null)
  const header = useRef(null)

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    function closeOutside(event) {
      if (!header.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', closeOutside)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [open])

  function visit(id) {
    setOpen(false)
    scrollToSection(id)
  }

  return <header className="due-landing-header">
    <div className="due-landing-wrap due-landing-header-inner" ref={header}>
      <LandingBrand />
      <nav className="due-landing-nav" aria-label="Product navigation">
        {navigation.map(([label, id]) => <button key={id} type="button" onClick={() => visit(id)}>{label}</button>)}
      </nav>
      <div className="due-landing-header-actions">
        <ThemeToggle />
        {!signedIn && <button type="button" className="due-landing-login" onClick={onLogin}>Log in</button>}
        <button type="button" className="due-landing-button due-landing-primary" onClick={openPrimary}>
          {signedIn ? 'Open workspace' : 'Sign up'} <ArrowUpRight size={16} aria-hidden="true" />
        </button>
        <button type="button" ref={trigger} className="due-landing-menu-trigger" aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(value => !value)}>
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      <nav className="due-landing-mobile-menu" id={menuId} aria-label="Mobile navigation" hidden={!open}>
        {navigation.map(([label, id]) => <button key={id} type="button" onClick={() => visit(id)}>{label}</button>)}
        {!signedIn && <button type="button" onClick={onLogin}>Log in <ArrowRight size={16} aria-hidden="true" /></button>}
      </nav>
    </div>
  </header>
}

function SampleWorkspace() {
  return <figure className="due-preview-board" aria-label="Sample dashboard showing outstanding balances, payments received, and recent invoices">
    <div aria-hidden="true">
      <div className="due-preview-head">
        <span className="due-preview-title"><ReceiptText size={15} strokeWidth={2.1} /> Overview</span>
        <span className="due-preview-label">Sample workspace</span>
      </div>
      <div className="due-preview-metrics">
        <div className="due-preview-outstanding">
          <span>Outstanding balance</span><strong>$8,420.00</strong><small>Across 5 open invoices</small>
        </div>
        <div className="due-preview-collections">
          <span>Payments received</span><strong>$12,680.00</strong>
          <div className="due-preview-bars">
            {[37, 54, 43, 76, 67, 94, 82].map((height, index) => <i key={height} style={{ '--bar-height': `${height}%`, '--bar-delay': `${index * 28}ms` }} />)}
          </div>
        </div>
      </div>
      <div className="due-preview-recent">Recent invoices</div>
      <div className="due-preview-invoices">
        {sampleInvoices.map(({ client, number, initials, status, amount }) => <div className="due-preview-row" key={number}>
          <span className="due-preview-initials">{initials}</span>
          <span className="due-preview-client"><strong>{client}</strong><small>{number}</small></span>
          <span className={`due-preview-status due-preview-${status.toLowerCase().replace(' ', '-')}`}>{status}</span>
          <strong className="due-preview-amount">{amount}</strong>
        </div>)}
      </div>
    </div>
  </figure>
}

function SampleInvoice() {
  return <figure className="due-invoice-paper" aria-label="Example invoice for 1,240 dollars with two itemized services">
    <div aria-hidden="true">
      <div className="due-invoice-top">
        <div><span>INVOICE</span><strong>INV-1043</strong></div>
        <span className="due-invoice-icon"><ReceiptText size={23} strokeWidth={1.6} /></span>
      </div>
      <div className="due-invoice-client"><small>Billed to</small><strong>Fieldwork Studio</strong></div>
      <div className="due-invoice-line"><span>Brand direction</span><strong>$940.00</strong></div>
      <div className="due-invoice-line"><span>Production files</span><strong>$300.00</strong></div>
      <div className="due-invoice-total"><span>Total due</span><strong>$1,240.00</strong></div>
      <div className="due-invoice-pdf"><Check size={13} strokeWidth={2.4} /> Ready to share as PDF</div>
    </div>
  </figure>
}

function ProductPreview() {
  const [preview, setPreview] = useState('overview')
  const panelId = useId()
  return <section className="due-preview" aria-label="Product preview">
    <div className="due-preview-toolbar">
      <p className="due-preview-caption"><span /> Product preview</p>
      <div className="due-preview-tabs" role="group" aria-label="Choose preview">
        <button type="button" aria-pressed={preview === 'overview'} aria-controls={panelId} onClick={() => setPreview('overview')}>
          <LayoutDashboard size={14} aria-hidden="true" /> Overview
        </button>
        <button type="button" aria-pressed={preview === 'invoice'} aria-controls={panelId} onClick={() => setPreview('invoice')}>
          <ReceiptText size={14} aria-hidden="true" /> Invoice
        </button>
      </div>
    </div>
    <div className="due-preview-stage" id={panelId}>{preview === 'overview' ? <SampleWorkspace /> : <SampleInvoice />}</div>
  </section>
}

export default function Landing({ onOpenWorkspace, onLogin, onSignup, signedIn = false }) {
  const startLabel = signedIn ? 'Open workspace' : 'Create your account'
  const openPrimary = signedIn ? onLogin : onSignup

  return <div className="due-landing" id="due-landing-top" tabIndex={-1}>
    <a className="skip-link" href="#due-landing-main" onClick={event => { event.preventDefault(); scrollToSection('due-landing-main') }}>Skip to content</a>
    <LandingHeader openPrimary={openPrimary} onLogin={onLogin} signedIn={signedIn} />
    <main id="due-landing-main" tabIndex={-1}>
      <section className="due-landing-wrap due-landing-hero" aria-labelledby="due-landing-title">
        <div className="due-landing-copy">
          <p className="due-landing-kicker"><span /> Invoicing for independent businesses</p>
          <h1 id="due-landing-title">From quote<br />to <span className="due-landing-highlight">payment.</span></h1>
          <p className="due-landing-intro">Create invoices, keep client details together, and see what’s owed in one workspace.</p>
          <div className="due-landing-hero-actions">
            <button type="button" className="due-landing-button due-landing-primary" onClick={openPrimary}>{startLabel} <ArrowUpRight size={18} aria-hidden="true" /></button>
            {!signedIn && <button type="button" className="due-landing-button due-landing-secondary" onClick={onOpenWorkspace}><LayoutDashboard size={17} aria-hidden="true" /> Explore the demo</button>}
          </div>
          <p className="due-landing-privacy"><LockKeyhole size={15} strokeWidth={1.7} aria-hidden="true" /> Private accounts on your own server</p>
        </div>
        <ProductPreview />
      </section>

      <section id="due-landing-product" tabIndex={-1} className="due-landing-section due-landing-product" aria-labelledby="due-landing-product-title">
        <div className="due-landing-wrap">
          <header className="due-landing-section-title"><h2 id="due-landing-product-title">The essentials for getting paid</h2></header>
          <div className="due-landing-feature-grid">
            {productFeatures.map(({ title, icon: Icon, description }) => <article className="due-landing-feature" key={title}>
              <span className="due-landing-feature-icon"><Icon size={22} strokeWidth={1.7} aria-hidden="true" /></span>
              <h3>{title}</h3><p>{description}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section id="due-landing-workflow" tabIndex={-1} className="due-landing-wrap due-landing-section due-landing-workflow" aria-labelledby="due-landing-workflow-title">
        <div className="due-invoice-example"><SampleInvoice /></div>
        <div className="due-landing-workflow-copy">
          <h2 id="due-landing-workflow-title">Issue invoices and track payments</h2>
          <ol>
            {workflowSteps.map(({ title, description }) => <li key={title}><h3>{title}</h3><p>{description}</p></li>)}
          </ol>
        </div>
      </section>

      <section id="due-landing-faq" tabIndex={-1} className="due-landing-section due-landing-questions" aria-labelledby="due-landing-faq-title">
        <div className="due-landing-wrap due-landing-faq">
          <h2 id="due-landing-faq-title">Questions about Duefolio</h2>
          <div className="due-landing-answers">
            {questions.map(({ title, answer }) => <details key={title}>
              <summary>{title}<ChevronDown size={19} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>)}
          </div>
        </div>
      </section>

      <section className="due-landing-wrap due-landing-bottom" aria-labelledby="due-landing-start-title">
        <div><h2 id="due-landing-start-title">Ready to create an invoice?</h2>{!signedIn && <p>Open a private workspace or try it with sample records.</p>}</div>
        <div className="due-landing-hero-actions">
          <button type="button" className="due-landing-button due-landing-primary" onClick={openPrimary}>{startLabel} <ArrowRight size={18} aria-hidden="true" /></button>
          {!signedIn && <button type="button" className="due-landing-button due-landing-secondary" onClick={onOpenWorkspace}>Explore the demo</button>}
        </div>
      </section>
    </main>
    <footer className="due-landing-footer"><div className="due-landing-wrap"><LandingBrand /><span>Self-hosted invoicing</span></div></footer>
  </div>
}
