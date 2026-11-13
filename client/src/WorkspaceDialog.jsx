import React, { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './workspace-views.css'

export function WorkspaceDialog({ title, onDismiss, children }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('[data-initial-focus]')?.focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="workspace-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onDismiss()
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onDismiss()
      }}
    >
      <div className="workspace-dialog-body">
        <div className="workspace-dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="workspace-icon-button" onClick={onDismiss} aria-label="Close dialog">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ConfirmAction({ action, onDismiss, onConfirm }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dismiss = () => { if (!busy) onDismiss() }

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await onConfirm()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspaceDialog title={action.title} onDismiss={dismiss}>
      <p className="workspace-dialog-copy">{action.description}</p>
      {error && <p className="workspace-feedback workspace-feedback-error" role="alert">{error}</p>}
      <div className="workspace-dialog-actions">
        <button type="button" className="button button-secondary" data-initial-focus onClick={dismiss} disabled={busy}>Cancel</button>
        <button type="button" className="button button-danger" onClick={confirm} disabled={busy}>{busy ? 'Saving…' : action.label}</button>
      </div>
    </WorkspaceDialog>
  )
}
