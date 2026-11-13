import React, { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Check, CircleAlert, FileText, House, LayoutDashboard, LogOut, Menu, Plus, ReceiptText, Search, Settings2, UsersRound, X } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles.css'
import './app-shell.css'
import Landing from './Landing.jsx'
import { AccountSecurity, AuthPage } from './AuthPage.jsx'
import { WorkspaceSearch } from './WorkspaceSearch.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import { requestApi } from './api.js'
import { DocumentDetail, DocumentEditor } from './DocumentViews.jsx'
import { ClientsView, SettingsView } from './WorkspaceViews.jsx'
import {
  createWorkspace, documentTotals, duplicateDocument, loadWorkspace,
  newDocument, readBackup, saveWorkspace, STORAGE_KEY, toInvoiceCsv, today, upsertDocument
} from './workspace-data.js'
import { Dashboard, DocumentsList } from './OverviewViews.jsx'

const APP_NAME = 'Duefolio'
const FILE_PREFIX = APP_NAME.toLowerCase()

const sections = [
  { path: 'overview', label: 'Overview', icon: LayoutDashboard },
  { path: 'invoices', label: 'Invoices', icon: ReceiptText },
  { path: 'quotes', label: 'Quotes', icon: FileText },
  { path: 'clients', label: 'Clients', icon: UsersRound },
  { path: 'settings', label: 'Settings', icon: Settings2 }
]

const subtitles = {
  overview: 'A snapshot of your invoices and incoming payments.',
  invoices: 'Create invoices, follow balances, and record payments.',
  quotes: 'Prepare estimates and turn accepted quotes into invoices.',
  clients: 'Manage the contacts you bill.',
  settings: 'Manage your business details and workspace data.'
}

const statusDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
})

function getRoute() {
  const hash = location.hash.slice(1).replace(/^\//, '') || 'home'
  const [path, query = ''] = hash.split('?')
  const parts = path.split('/')
  const demo = parts[0] === 'demo'
  const [page, id, action] = demo ? parts.slice(1) : parts
  return { hash, page: page || 'overview', id, action, demo, query: new URLSearchParams(query) }
}

function navigateApp(path, replace = false) {
  const hash = '#/' + path
  if (replace) {
    history.replaceState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    location.hash = hash
  }
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Brand({ href }) {
  return <a className="brand" href={href('overview')} aria-label={APP_NAME + ' overview'}>
    <img className="brand-mark" src={import.meta.env.BASE_URL + 'duefolio.svg'} width="36" height="36" alt="" />
    <span>{APP_NAME}</span>
  </a>
}

function Sidebar({ active, menuOpen, onClose, onChoose, href, account, onLogout, loggingOut }) {
  return <>
    {menuOpen && <button data-print-hide className="nav-backdrop" tabIndex={-1} onClick={onClose} aria-label="Close navigation" />}
    <aside id="workspace-navigation" data-print-hide className={'sidebar' + (menuOpen ? ' sidebar-open' : '')}>
      <div className="sidebar-brand"><Brand href={href} /><button className="icon-button mobile-only" onClick={onClose} aria-label="Close menu"><X size={20} /></button></div>
      <nav className="navigation" aria-label="Workspace">
        <span className="nav-caption">Workspace</span>
        {sections.map(({ path, label, icon: Icon }) => <a
          key={path} className={active === path ? 'nav-link is-active' : 'nav-link'}
          aria-current={active === path ? 'page' : undefined} href={href(path)} onClick={onChoose}
        ><Icon size={18} strokeWidth={1.8} /><span>{label}</span></a>)}
      </nav>
      <div className="workspace-identity">
        <a className="nav-link" href="#/home"><House size={17} /> Website</a>
        <div className="sidebar-footer">
          {account ? <span className="workspace-avatar">{account.user.email[0].toUpperCase()}</span> : <span className="local-mark"><span /></span>}
          <div><strong>{account ? 'Private workspace' : 'Browser workspace'}</strong><small title={account?.user.email}>{account ? account.user.email : 'Saved on this device'}</small></div>
          {account && <button type="button" className="icon-button workspace-logout" onClick={onLogout} disabled={loggingOut} aria-label="Log out" title="Log out"><LogOut size={16} /></button>}
        </div>
      </div>
    </aside>
  </>
}

function PageHeading({ page, action }) {
  const title = sections.find(item => item.path === page)?.label
  return <div className="page-heading">
    <div><h1>{title}</h1><p>{subtitles[page]}</p></div>
    {action}
  </div>
}

function DraftView({ workspace, type, onSave, navigate }) {
  const [draft] = useState(() => newDocument(workspace, type))
  return <DocumentEditor
    isNew document={draft} clients={workspace.clients} settings={workspace.settings}
    onSave={onSave} onCancel={() => navigate(type === 'quote' ? 'quotes' : 'invoices')}
    onManageClients={() => navigate('clients')}
  />
}

function restoreInitialWorkspace() {
  try {
    return { workspace: loadWorkspace(), error: '' }
  } catch {
    return {
      workspace: createWorkspace(false),
      error: 'Saved workspace data could not be read. Restore a backup or clear the workspace in Settings.'
    }
  }
}

function canonicalJson(value) {
  return JSON.stringify(value, (_, entry) => entry && typeof entry === 'object' && !Array.isArray(entry)
    ? Object.fromEntries(Object.entries(entry).sort(([left], [right]) => left.localeCompare(right)))
    : entry)
}

function Workspace({ route, account, onWorkspaceState, onLogout, onSessionExpired }) {
  const [local, setLocal] = useState(() => account ? { workspace: null, error: '' } : restoreInitialWorkspace())
  const workspace = account?.workspace ?? local.workspace
  const [notice, setNotice] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const saving = useRef(false)
  const { page, id, action, query } = route
  const prefix = route.demo ? 'demo/' : ''
  const href = path => '#/' + prefix + path
  const navigate = (path, replace) => navigateApp(prefix + path, replace)
  const currentDocument = page === 'documents' && workspace.documents.find(entry => entry.id === id)
  const active = page === 'documents' ? currentDocument?.type === 'quote' ? 'quotes' : 'invoices'
    : page === 'new' ? id === 'quote' ? 'quotes' : 'invoices' : page
  const activeLabel = sections.find(item => item.path === active)?.label || 'Workspace'

  useEffect(() => {
    if (account) return
    function onStorageChange(event) {
      if (event.storageArea !== localStorage || (event.key !== null && event.key !== STORAGE_KEY)) return
      setLocal(restoreInitialWorkspace())
    }
    window.addEventListener('storage', onStorageChange)
    return () => window.removeEventListener('storage', onStorageChange)
  }, [Boolean(account)])

  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (!event.repeat) setSearchOpen(open => !open)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => { setMenuOpen(false) }, [route.hash])
  useEffect(() => { window.scrollTo(0, 0) }, [page, id, action])

  useEffect(() => {
    if (!menuOpen) return
    document.querySelector('#workspace-navigation .mobile-only')?.focus()
    function onEscape(event) {
      if (event.key === 'Escape') closeMenu()
    }
    // The page behind the drawer is inert, so close the drawer when the layout
    // switches to the permanent sidebar.
    const wideLayout = window.matchMedia('(min-width: 701px)')
    function onLayoutChange() { if (wideLayout.matches) setMenuOpen(false) }
    onLayoutChange()
    window.addEventListener('keydown', onEscape)
    wideLayout.addEventListener('change', onLayoutChange)
    return () => {
      window.removeEventListener('keydown', onEscape)
      wideLayout.removeEventListener('change', onLayoutChange)
    }
  }, [menuOpen])

  function closeMenu() {
    // Leave the inert state before returning focus to the menu button behind the drawer.
    flushSync(() => setMenuOpen(false))
    document.getElementById('workspace-menu-toggle')?.focus()
  }

  function chooseMenuLink() {
    if (!menuOpen) return
    setMenuOpen(false)
    // Start keyboard and screen reader users on the chosen page, not the hidden drawer link.
    window.requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }))
  }

  async function commit(update, message, replace = false) {
    if (saving.current) throw new Error('A workspace change is already saving. Try again in a moment.')
    saving.current = true
    try {
      const next = update(account || replace ? workspace : loadWorkspace(workspace))
      if (account) {
        const saved = await requestApi('workspace', { method: 'PUT', body: { workspace: next, revision: account.revision } })
        onWorkspaceState(saved)
      } else {
        saveWorkspace(next)
        setLocal({ workspace: next, error: '' })
      }
      if (message) setNotice(message)
      return next
    } catch (error) {
      if (error.status === 409 && error.data?.workspace) onWorkspaceState(error.data)
      if (error.status === 401) onSessionExpired()
      setNotice(error.message || 'Could not save workspace changes.')
      throw error
    } finally {
      saving.current = false
    }
  }

  async function saveDocument(document, original) {
    try {
      await commit(latest => {
        if (!currentDocument) {
          return upsertDocument(latest, { ...document, number: newDocument(latest, document.type).number })
        }
        const saved = latest.documents.find(entry => entry.id === document.id)
        if (canonicalJson(saved) !== canonicalJson(original)) {
          throw new Error('This document changed in another tab. Reopen it to edit the latest version.')
        }
        return upsertDocument(latest, document)
      }, 'Document saved.')
      if (getRoute().hash === route.hash) navigate('documents/' + document.id, true)
      return true
    } catch {
      return false
    }
  }

  async function saveDocumentChange(update, message) {
    try {
      await commit(latest => {
        const saved = latest.documents.find(entry => entry.id === currentDocument.id)
        if (!saved) throw new Error('This document has been removed.')
        return upsertDocument(latest, update(saved))
      }, message)
      return true
    } catch {
      return false
    }
  }

  async function copyDocument(type) {
    try {
      let copy
      await commit(latest => {
        const source = latest.documents.find(entry => entry.id === currentDocument.id)
        if (!source) throw new Error('This document has been removed.')
        copy = duplicateDocument(latest, source, type)
        return upsertDocument(latest, copy)
      }, type ? 'Invoice draft created.' : 'Document duplicated.')
      if (getRoute().hash === route.hash) navigate('documents/' + copy.id + '/edit')
    } catch {
      // The current document stays open.
    }
  }

  async function deleteDocument() {
    try {
      await commit(latest => ({
        ...latest, documents: latest.documents.filter(entry => entry.id !== currentDocument.id)
      }), 'Document deleted.')
      if (getRoute().hash === route.hash) navigate(active, true)
    } catch {
      // The current document stays open.
    }
  }

  function exportCsv(ids) {
    const type = page === 'quotes' ? 'quote' : 'invoice'
    const selected = Array.isArray(ids) ? new Set(ids) : null
    const records = { ...workspace, documents: workspace.documents.filter(entry => entry.type === type && (!selected || selected.has(entry.id))) }
    download(FILE_PREFIX + '-' + page + '-' + today() + '.csv', '\uFEFF' + toInvoiceCsv(records), 'text/csv;charset=utf-8')
    setNotice('CSV downloaded.')
  }

  async function logout() {
    if (saving.current) { setNotice('Wait for the current change to finish saving.'); return }
    setLoggingOut(true)
    try { await onLogout() } catch (error) { setNotice(error.message) } finally { setLoggingOut(false) }
  }

  const newButton = type => <a className="button button-primary" href={href('new/' + type)}>
    <Plus size={17} /> New {type}
  </a>
  const onOpen = entry => navigate('documents/' + entry.id)

  let content
  if (page === 'overview') {
    content = <>
      <PageHeading page={page} action={newButton('invoice')} />
      {account && <GettingStarted workspace={workspace} href={href} />}
      <Dashboard workspace={workspace} onOpen={onOpen} href={href} />
    </>
  } else if (page === 'invoices' || page === 'quotes') {
    const type = page === 'quotes' ? 'quote' : 'invoice'
    content = <>
      <PageHeading page={page} action={newButton(type)} />
      <DocumentsList
        key={route.hash} workspace={workspace} type={type}
        initialStatus={query.get('status') || 'All'} initialCurrency={query.get('currency')}
        initialAge={query.get('age')} onOpen={onOpen} onExport={exportCsv} href={href}
      />
    </>
  } else if (page === 'clients') {
    content = <>
      <PageHeading page={page} />
      <ClientsView
        key={route.hash} clients={workspace.clients} documents={workspace.documents} initialSearch={query.get('search') || ''}
        onSave={(client, original) => commit(latest => {
          if (original && canonicalJson(latest.clients.find(entry => entry.id === client.id)) !== canonicalJson(original)) {
            throw new Error('This client changed in another tab. Reopen it to edit the latest version.')
          }
          return { ...latest, clients: original ? latest.clients.map(entry => entry.id === client.id ? client : entry) : [...latest.clients, client] }
        }, 'Client saved.')}
        onDelete={clientId => commit(latest => {
          if (latest.documents.some(entry => entry.clientId === clientId)) {
            throw new Error('This client is linked to a saved document.')
          }
          return { ...latest, clients: latest.clients.filter(entry => entry.id !== clientId) }
        }, 'Client removed.')}
      />
    </>
  } else if (page === 'settings') {
    content = <>
      <PageHeading page={page} />
      <SettingsView
        settings={workspace.settings} account={Boolean(account)}
        onSave={settings => commit(latest => ({ ...latest, settings }), 'Settings saved.')}
        onExport={() => download(FILE_PREFIX + '-backup-' + today() + '.json', JSON.stringify(workspace, null, 2), 'application/json')}
        onImport={text => {
          const imported = readBackup(text)
          return commit(() => imported, 'Backup restored.', true)
        }}
        onReset={() => commit(() => createWorkspace(false), 'Workspace cleared.', true)}
        onSample={() => commit(() => createWorkspace(), 'Sample workspace loaded.', true)}
        onImportBrowser={account && hasBrowserWorkspace() ? () => commit(() => loadWorkspace(), 'Browser workspace imported.', true) : undefined}
      />
      {account && <AccountSecurity email={account.user.email} onChangePassword={body => requestApi('password', { method: 'POST', body })} />}
    </>
  } else if (page === 'new' && ['invoice', 'quote'].includes(id)) {
    content = <DraftView key={id} type={id} workspace={workspace} onSave={saveDocument} navigate={navigate} />
  } else if (currentDocument && action === 'edit') {
    content = <DocumentEditor
      key={id} document={currentDocument} clients={workspace.clients} settings={workspace.settings}
      onSave={saveDocument} onCancel={() => navigate('documents/' + id, true)}
      onManageClients={() => navigate('clients')}
    />
  } else if (currentDocument && !action) {
    content = <DocumentDetail
      key={id} document={currentDocument} settings={workspace.settings}
      client={workspace.clients.find(client => client.id === currentDocument.clientId)}
      onBack={() => navigate(active)} onEdit={() => navigate('documents/' + id + '/edit')}
      onDelete={deleteDocument} onDuplicate={() => copyDocument()} onConvert={() => copyDocument('invoice')}
      onIssue={() => saveDocumentChange(document => ({ ...document, stage: 'issued' }), 'Document issued.')}
      onAccept={() => saveDocumentChange(document => ({ ...document, stage: 'accepted' }), 'Quote accepted.')}
      onAddPayment={payment => saveDocumentChange(document => {
        if (payment.amount > documentTotals(document).balance) throw new Error('Payment exceeds the remaining balance.')
        return { ...document, payments: [...document.payments, payment] }
      }, 'Payment recorded.')}
      onRemovePayment={paymentId => saveDocumentChange(document => ({
        ...document, payments: document.payments.filter(payment => payment.id !== paymentId)
      }), 'Payment removed.')}
    />
  } else {
    content = <div className="panel empty-panel"><FileText size={28} /><h1>Page unavailable</h1>
      <p>The page or document could not be found in this workspace.</p>
      <a className="button button-primary" href={href('overview')}>Back to overview <ArrowRight size={16} /></a>
    </div>
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" inert={menuOpen} onClick={event => {
      event.preventDefault()
      document.getElementById('main-content').focus()
    }}>Skip to content</a>
    <Sidebar active={active} menuOpen={menuOpen} onClose={closeMenu} onChoose={chooseMenuLink} href={href} account={account} onLogout={logout} loggingOut={loggingOut} />
    <div className="app-body" inert={menuOpen}>
      <header data-print-hide className="topbar">
        <div className="topbar-trail">
          <button id="workspace-menu-toggle" className="icon-button mobile-only" onClick={() => setMenuOpen(true)} aria-label="Open navigation"
            aria-expanded={menuOpen} aria-controls="workspace-navigation"><Menu size={22} /></button>
          <span>Workspace</span><span className="trail-divider">/</span><strong>{activeLabel}</strong>
        </div>
        <div className="workspace-top-actions">
          <button type="button" className="workspace-quick-open" onClick={() => setSearchOpen(true)} aria-label="Search workspace"><Search size={17} /><span>Search workspace</span><kbd>Ctrl K</kbd></button>
          <ThemeToggle />
          <time dateTime={today()}>{statusDate.format(new Date())}</time>
        </div>
      </header>
      <main id="main-content" className="page-main" tabIndex={-1}>
        {local.error && <div data-print-hide className="storage-warning" role="alert"><CircleAlert size={19} /><span>{local.error}</span><a href={href('settings')}>Open Settings</a></div>}
        {!account && <div className="demo-banner" data-print-hide><span><strong>Browser workspace</strong> · Changes stay on this device.</span><a href="#/signup">Create a private account <ArrowRight size={15} /></a></div>}
        <div className="workspace-page" key={page + '/' + (id || '') + '/' + (action || '')}>{content}</div>
      </main>
    </div>
    {notice && <div data-print-hide className="toast" role="status">{notice}
      <button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={17} /></button>
    </div>}
    {searchOpen && <WorkspaceSearch workspace={workspace} onClose={() => setSearchOpen(false)} onNavigate={path => { setSearchOpen(false); setMenuOpen(false); navigate(path) }} />}
  </div>
}

function hasBrowserWorkspace() {
  try { return localStorage.getItem(STORAGE_KEY) !== null } catch { return false }
}

function GettingStarted({ workspace, href }) {
  const steps = [
    { label: 'Set up business details', path: 'settings', complete: Boolean(workspace.settings.businessName) },
    { label: 'Add a client', path: 'clients', complete: workspace.clients.length > 0 },
    { label: 'Create an invoice', path: 'new/invoice', complete: workspace.documents.some(entry => entry.type === 'invoice') },
  ]
  if (steps.every(step => step.complete)) return null
  return <section className="panel setup-panel" aria-label="Get started">
    <div><h2>Set up your workspace</h2><p>Complete {steps.filter(step => !step.complete).length} remaining steps to get started.</p></div>
    <div className="setup-steps">{steps.map(step => step.complete
      ? <span key={step.path}><Check size={16} />{step.label}</span>
      : <a key={step.path} href={href(step.path)}>{step.label}<ArrowRight size={15} /></a>)}</div>
  </section>
}

function App() {
  const [route, setRoute] = useState(getRoute)
  const [session, setSession] = useState(null)
  const [sessionError, setSessionError] = useState('')
  const [authReason, setAuthReason] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    function onRouteChange() { setRoute(getRoute()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onRouteChange)
    return () => window.removeEventListener('hashchange', onRouteChange)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    requestApi('session', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setSession(current => current ?? data) })
      .catch(error => { if (error.name !== 'AbortError') setSessionError(error.message) })
    return () => controller.abort()
  }, [attempt])

  const goDemo = () => navigateApp('demo/overview')
  const goHome = () => navigateApp('home')
  const goAccount = mode => navigateApp(session?.user ? 'overview' : mode)
  if (!route.demo && route.page === 'home') {
    return <Landing signedIn={Boolean(session?.user)} onOpenWorkspace={goDemo} onLogin={() => goAccount('login')} onSignup={() => goAccount('signup')} />
  }

  const authRoute = !route.demo && ['signup', 'login'].includes(route.page)
  if (!route.demo && !authRoute && session === null) {
    return <main className="session-screen"><div className="panel empty-panel">
      <h1>{sessionError ? 'Workspace unavailable' : 'Opening your workspace'}</h1>
      {sessionError && <><p>{sessionError}</p><button className="button button-primary" onClick={() => { setSessionError(''); setAttempt(value => value + 1) }}>Retry</button><button className="button button-secondary" onClick={goDemo}>Open browser workspace</button></>}
    </div></main>
  }

  if (authRoute || (!route.demo && !session?.user)) {
    const mode = route.page === 'signup' ? 'signup' : 'login'
    return <AuthPage key={mode} mode={mode} reason={authReason || (!authRoute ? 'Log in to open this private workspace.' : '')}
      onMode={next => navigateApp(next)} onHome={goHome} onDemo={goDemo}
      onSubmit={async (type, body) => {
        const data = await requestApi(type, { method: 'POST', body })
        setSession(data)
        setAuthReason('')
        if (authRoute) navigateApp('overview', true)
      }} />
  }

  const account = route.demo ? null : session
  return <Workspace key={account?.user.email ?? 'browser'} route={route} account={account}
    onWorkspaceState={data => setSession(current => current?.user?.email === account?.user.email && data.revision >= current.revision
      ? { ...current, workspace: data.workspace, revision: data.revision } : current)}
    onSessionExpired={() => { setSession({ user: null }); setAuthReason('Your session ended. Log in to continue.'); navigateApp('login', true) }}
    onLogout={async () => { await requestApi('logout', { method: 'POST' }); setSession({ user: null }); setAuthReason(''); navigateApp('home', true) }} />
}

createRoot(document.getElementById('root')).render(<App />)
