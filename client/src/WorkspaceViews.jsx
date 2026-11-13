import React, { useRef, useState } from 'react'
import {
  Building2,
  Database,
  Download,
  FlaskConical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { CURRENCIES, newClient, readBackup } from './workspace-data.js'
import { ConfirmAction, WorkspaceDialog } from './WorkspaceDialog.jsx'

function ClientForm({ client, editing, linked, onSave, onDelete, onDismiss }) {
  const [draft, setDraft] = useState(client)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dismiss = () => { if (!busy) onDismiss() }

  function updateField(event) {
    const { name, value } = event.target
    setDraft((current) => ({ ...current, [name]: value }))
    setError('')
  }

  async function save(event) {
    event.preventDefault()
    if (!draft.name.trim()) {
      setError('Enter a company or client name.')
      return
    }

    setBusy(true)
    try {
      await onSave({
        ...draft,
        name: draft.name.trim(),
        contact: draft.contact.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        address: draft.address.trim(),
      }, editing ? client : null)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspaceDialog title={editing ? 'Edit client' : 'New client'} onDismiss={dismiss}>
      <form className="workspace-form" onSubmit={save}>
        <label>
          Company or client name
          <input name="name" value={draft.name} onChange={updateField} required data-initial-focus />
        </label>
        <label>
          Contact person
          <input name="contact" value={draft.contact} onChange={updateField} />
        </label>
        <div className="workspace-fields">
          <label>
            Email address
            <input name="email" type="email" value={draft.email} onChange={updateField} />
          </label>
          <label>
            Phone number
            <input name="phone" type="tel" value={draft.phone} onChange={updateField} />
          </label>
        </div>
        <label>
          Billing address
          <textarea name="address" rows={3} value={draft.address} onChange={updateField} />
        </label>
        {error && <p className="workspace-feedback workspace-feedback-error" role="alert">{error}</p>}
        {linked && <p className="workspace-field-help">This client can be removed once its documents are deleted or assigned to another client.</p>}
        <div className="workspace-dialog-actions">
          {editing && !linked && (
            <button type="button" className="workspace-remove-link" onClick={onDelete} disabled={busy}>
              <Trash2 size={15} /> Remove
            </button>
          )}
          <button type="button" className="button button-secondary" onClick={dismiss} disabled={busy}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add client'}</button>
        </div>
      </form>
    </WorkspaceDialog>
  )
}

function clientInitials(name) {
  return name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()
}

function clientColor(name) {
  return Array.from(name).reduce((total, character) => total + character.codePointAt(0), 0) % 4
}

export function ClientsView({ clients, documents, initialSearch = '', onSave, onDelete }) {
  const [query, setQuery] = useState(initialSearch)
  const searchRef = useRef(null)
  const [editor, setEditor] = useState(null)
  const [removal, setRemoval] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const search = query.trim().toLocaleLowerCase()
  const visibleClients = clients.filter((client) => (
    [client.name, client.contact, client.email, client.phone].some((value) => value.toLocaleLowerCase().includes(search))
  ))
  const documentCounts = new Map()

  for (const document of documents) {
    documentCounts.set(document.clientId, (documentCounts.get(document.clientId) ?? 0) + 1)
  }

  function openNewClient() {
    setFeedback(null)
    setEditor({ client: newClient(), editing: false })
  }

  function openClient(client) {
    setFeedback(null)
    setEditor({ client, editing: true })
  }

  async function saveClient(client, original) {
    await onSave(client, original)
    setFeedback({ message: editor.editing ? 'Client updated.' : 'Client added.' })
    setEditor(null)
  }

  async function deleteClient() {
    try {
      if (documentCounts.has(removal.id)) throw new Error('This client has linked documents.')
      await onDelete(removal.id)
      setFeedback({ message: 'Client removed.' })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    }
    setRemoval(null)
  }

  return (
    <section className="workspace-panel" aria-labelledby="client-directory-heading">
      <div className="workspace-panel-heading workspace-directory-heading">
        <div>
          <h2 id="client-directory-heading">Client directory</h2>
          <p aria-live="polite">{search
            ? `${visibleClients.length} of ${clients.length} clients`
            : `${clients.length} ${clients.length === 1 ? 'client' : 'clients'} in your workspace`}</p>
        </div>
        <div className="workspace-directory-controls">
          <div className="workspace-search">
            <Search size={17} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Search clients" placeholder="Search clients…" value={query} onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" className="workspace-search-clear" onClick={() => {
              searchRef.current.focus()
              setQuery('')
            }} aria-label="Clear client search"><X size={15} aria-hidden="true" /></button>}
          </div>
          <button type="button" className="button button-primary" onClick={openNewClient}><Plus size={17} aria-hidden="true" /> New client</button>
        </div>
      </div>
      {feedback && (
        <p className={`workspace-feedback workspace-directory-feedback${feedback.error ? ' workspace-feedback-error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>
      )}
      {visibleClients.length > 0 ? (
        <div className="workspace-table-scroll" tabIndex={0} role="region" aria-label="Client directory table">
          <table className="workspace-client-table">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Contact</th>
                <th scope="col">Documents</th>
                <th scope="col" className="workspace-client-action-heading"><span>Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visibleClients.map((client) => {
                const count = documentCounts.get(client.id) ?? 0
                const contact = client.contact || client.email || client.phone

                return (
                  <tr key={client.id}>
                    <th scope="row">
                      <div className="workspace-client-name">
                        <span className={`workspace-client-avatar workspace-client-avatar-${clientColor(client.name)}`} aria-hidden="true">{clientInitials(client.name)}</span>
                        <span>
                          {client.name}
                          <small className="workspace-client-summary">
                            {contact && <span>{contact}</span>}
                            <span>{count} {count === 1 ? 'document' : 'documents'}</span>
                          </small>
                        </span>
                      </div>
                    </th>
                    <td>
                      <div className="workspace-client-contact">
                        <span>{contact || '—'}</span>
                        {client.contact && (client.email || client.phone) && <small>{client.email || client.phone}</small>}
                      </div>
                    </td>
                    <td><span className="workspace-document-count">{count}</span></td>
                    <td><button type="button" className="workspace-icon-button" onClick={() => openClient(client)} aria-label={`Edit ${client.name}`}><Pencil size={16} /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="workspace-empty">
          <span className="workspace-empty-icon"><Users size={22} aria-hidden="true" /></span>
          <h3>{search ? 'No matching clients' : 'Your directory is empty'}</h3>
          <p>{search ? 'Try another company name, email, or phone number.' : 'Add billing contacts to reuse their details on invoices and quotes.'}</p>
          {search
            ? <button type="button" className="button button-secondary" onClick={() => setQuery('')}>Clear search</button>
            : <button type="button" className="button button-secondary" onClick={openNewClient}><Plus size={17} aria-hidden="true" /> Add your first client</button>}
        </div>
      )}
      {editor && (
        <ClientForm
          key={editor.client.id}
          client={editor.client}
          editing={editor.editing}
          linked={documentCounts.has(editor.client.id)}
          onSave={saveClient}
          onDelete={() => {
            setRemoval(editor.client)
            setEditor(null)
          }}
          onDismiss={() => setEditor(null)}
        />
      )}
      {removal && (
        <ConfirmAction
          action={{ title: 'Remove client?', description: `${removal.name} will be removed from the client directory.`, label: 'Remove client' }}
          onDismiss={() => setRemoval(null)}
          onConfirm={deleteClient}
        />
      )}
    </section>
  )
}

const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' })

function BusinessSettings({ settings, onSave }) {
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(settings)
  const [feedback, setFeedback] = useState(null)

  function updateField(event) {
    const { name, value } = event.target
    setDraft((current) => ({ ...current, [name]: value }))
    setFeedback(null)
  }

  async function save(event) {
    event.preventDefault()
    const next = {
      ...draft,
      businessName: draft.businessName.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      invoicePrefix: draft.invoicePrefix.trim(),
      quotePrefix: draft.quotePrefix.trim(),
    }

    if (!next.invoicePrefix || !next.quotePrefix) {
      setFeedback({ error: true, message: 'Enter both document prefixes.' })
      return
    }

    setBusy(true)
    try {
      await onSave(next)
      setDraft(next)
      setFeedback({ message: 'Settings saved.' })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="workspace-panel" aria-labelledby="workspace-business-heading">
      <div className="workspace-panel-heading workspace-settings-heading">
        <span className="workspace-settings-icon"><Building2 size={18} /></span>
        <div>
          <h2 id="workspace-business-heading">Business details</h2>
          <p>Manage your sender information and defaults for new documents.</p>
        </div>
      </div>
      <form className="workspace-form workspace-settings-form" onSubmit={save}>
        <div className="workspace-fields">
          <label>
            Business name
            <input name="businessName" value={draft.businessName} onChange={updateField} />
          </label>
          <label>
            Business email
            <input name="email" type="email" value={draft.email} onChange={updateField} />
          </label>
        </div>
        <label>
          Business address
          <textarea name="address" rows={3} value={draft.address} onChange={updateField} />
        </label>
        <label>
          Default currency
          <select name="currency" value={draft.currency} onChange={updateField}>
            {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency} · {currencyNames.of(currency)}</option>)}
          </select>
          <small className="workspace-field-help">Applies to new invoices and quotes.</small>
        </label>
        <div className="workspace-fields">
          <label>
            Invoice prefix
            <input name="invoicePrefix" value={draft.invoicePrefix} onChange={updateField} required />
          </label>
          <label>
            Quote prefix
            <input name="quotePrefix" value={draft.quotePrefix} onChange={updateField} required />
          </label>
        </div>
        <div className="workspace-settings-save">
          {feedback && <p className={`workspace-feedback${feedback.error ? ' workspace-feedback-error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
        </div>
      </form>
    </section>
  )
}

export function SettingsView({ settings, onSave, onExport, onImport, onReset, onSample, account, onImportBrowser }) {
  const [action, setAction] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [revision, setRevision] = useState(0)
  const inputRef = useRef(null)

  function downloadBackup() {
    try {
      onExport()
      setFeedback({ message: 'Backup downloaded.' })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    }
  }

  async function pickBackup(event) {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return

    try {
      const contents = await file.text()
      readBackup(contents)
      setFeedback(null)
      setAction({
        title: 'Restore this backup?',
        description: `${file.name} will replace the current clients, documents, and business settings.`,
        label: 'Restore backup',
        perform: () => onImport(contents),
        message: 'Backup restored.',
      })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    }
  }

  async function confirmAction() {
    try {
      await action.perform()
      setRevision((current) => current + 1)
      setFeedback({ message: action.message })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    }
    setAction(null)
  }

  return (
    <div className="workspace-settings-grid">
      <BusinessSettings key={revision} settings={settings} onSave={onSave} />
      <section className="workspace-panel" aria-labelledby="workspace-data-heading">
        <div className="workspace-panel-heading workspace-settings-heading">
          <span className="workspace-settings-icon"><Database size={18} /></span>
          <div>
            <h2 id="workspace-data-heading">Workspace data</h2>
            <p>{account ? 'Your workspace is saved to your account on this server.' : 'Your workspace is stored in this browser.'}</p>
          </div>
        </div>
        <div className="workspace-data-actions">
          <div className="workspace-data-row">
            <h3>Download a backup</h3>
            <p>Save clients, documents, and settings in one JSON file.</p>
            <button type="button" className="button button-secondary" onClick={downloadBackup}><Download size={16} /> Download backup</button>
          </div>
          <div className="workspace-data-row">
            <h3>Restore a backup</h3>
            <p>Replace this workspace with a previously saved JSON file.</p>
            <input ref={inputRef} type="file" accept=".json,application/json" hidden onChange={pickBackup} />
            <button type="button" className="button button-secondary" onClick={() => inputRef.current.click()}><Upload size={16} /> Choose backup file</button>
          </div>
          {onImportBrowser && <div className="workspace-data-row">
            <h3>Import from this browser</h3>
            <p>Copy existing browser data into your private workspace.</p>
            <button type="button" className="button button-secondary" onClick={() => setAction({
              title: 'Import browser workspace?',
              description: 'This replaces the clients, documents, and settings in your account with a copy of the browser workspace.',
              label: 'Import browser workspace', perform: onImportBrowser, message: 'Browser workspace imported.',
            })}><Upload size={16} /> Import browser workspace</button>
          </div>}
          {onSample && (
            <div className="workspace-data-row">
              <h3>Load sample data</h3>
              <p>Replace your workspace with example clients and documents.</p>
              <button type="button" className="button button-secondary" onClick={() => setAction({
                title: 'Load sample data?',
                description: 'Sample clients, documents, and settings will replace your current workspace.',
                label: 'Load sample data',
                perform: onSample,
                message: 'Sample workspace loaded.',
              })}><FlaskConical size={16} /> Load sample data</button>
            </div>
          )}
          <div className="workspace-data-row">
            <h3>Clear workspace</h3>
            <p>Delete all clients and documents and restore default settings.</p>
            <button type="button" className="workspace-remove-link" onClick={() => setAction({
              title: 'Clear this workspace?',
              description: 'This removes all clients and documents from the current workspace and resets business settings.',
              label: 'Clear workspace',
              perform: onReset,
              message: 'Workspace cleared.',
            })}><Trash2 size={16} /> Clear workspace</button>
          </div>
          {feedback && <p className={`workspace-feedback${feedback.error ? ' workspace-feedback-error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
        </div>
      </section>
      {action && <ConfirmAction action={action} onDismiss={() => setAction(null)} onConfirm={confirmAction} />}
    </div>
  )
}
