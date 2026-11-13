import React, { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, FileText, Plus, Search, Settings2, UserRound, X } from 'lucide-react'

const actions = [
  { id: 'new-invoice', title: 'New invoice', path: 'new/invoice', icon: Plus },
  { id: 'new-quote', title: 'New quote', path: 'new/quote', icon: Plus },
  { id: 'clients', title: 'Client directory', path: 'clients', icon: UserRound },
  { id: 'settings', title: 'Workspace settings', path: 'settings', icon: Settings2 },
]

export function WorkspaceSearch({ workspace, onClose, onNavigate }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const search = query.trim().toLowerCase()
  const contains = (...values) => values.some(value => value?.toLowerCase().includes(search))
  const clientsById = new Map(workspace.clients.map(client => [client.id, client.name]))
  const documents = search ? workspace.documents
    .filter(entry => contains(entry.number, entry.label, clientsById.get(entry.clientId), entry.notes))
    .slice(0, 6)
    .map(entry => ({
      id: entry.id, title: entry.number, meta: clientsById.get(entry.clientId) || entry.label,
      path: 'documents/' + entry.id, icon: FileText,
    })) : []
  const clients = search ? workspace.clients
    .filter(client => contains(client.name, client.email, client.contact))
    .slice(0, 5)
    .map(client => ({
      id: client.id, title: client.name, meta: client.email || 'Client',
      path: 'clients?search=' + encodeURIComponent(client.name), icon: UserRound,
    })) : []
  const options = [...actions.filter(action => !search || contains(action.title)), ...documents, ...clients].slice(0, 10)
  const active = Math.min(index, options.length - 1)

  useEffect(() => {
    const modal = dialog.current
    modal.showModal()
    input.current.focus()
    return () => modal.close()
  }, [])

  function onKeyDown(event) {
    if (!options.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const offset = event.key === 'ArrowDown' ? 1 : -1
      setIndex((active + offset + options.length) % options.length)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      onNavigate(options[active].path)
    }
  }

  return <dialog ref={dialog} className="quick-search" aria-label="Search workspace" onCancel={event => {
    event.preventDefault()
    onClose()
  }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="quick-search-inner">
      <div className="quick-search-header">
        <Search size={21} />
        <input ref={input} role="combobox" aria-label="Find invoices, quotes, and clients" aria-expanded="true"
          aria-controls={listId} aria-autocomplete="list" aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
          placeholder="Find invoices, quotes, and clients…" value={query}
          onChange={event => { setQuery(event.target.value); setIndex(0) }} onKeyDown={onKeyDown} />
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close search"><X size={19} /></button>
      </div>
      <div className="quick-search-results" role="listbox" id={listId} aria-label="Search results">
        {options.map(({ id, title, meta, path, icon: Icon }, position) => <div
          role="option" key={id} id={listId + '-' + position} aria-selected={position === active}
          className={position === active ? 'quick-result quick-result-active' : 'quick-result'}
          onMouseMove={() => setIndex(position)} onMouseDown={event => event.preventDefault()} onClick={() => onNavigate(path)}>
          <span className="quick-result-icon"><Icon size={16} /></span><strong>{title}</strong>{meta && <small>{meta}</small>}<ArrowRight size={15} />
        </div>)}
      </div>
      {options.length === 0 && <p className="quick-search-empty" role="status">No matching records or actions.</p>}
      <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span></footer>
    </div>
  </dialog>
}
