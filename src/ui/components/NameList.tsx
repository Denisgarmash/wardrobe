import { useState } from 'react'
import { uk } from '../../i18n/uk'
import { attempt } from '../attempt'
import { nameErrorText } from '../nameError'
import { useToast } from '../toast'
import { ConfirmDialog } from './ConfirmDialog'
import { InlineName } from './InlineName'

interface Row {
  id: string
  name: string
}

interface Props {
  items: Row[]
  emptyText: string
  addLabel: string
  addPlaceholder: string
  onAdd: (name: string) => Promise<unknown>
  /** Rejects with Error('empty-name') or Error('duplicate-name'). */
  onRename: (id: string, name: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  /** The question to ask before deleting, which should say what happens to the things that use the name. */
  deleteWarning: (row: Row) => Promise<string>
}

/** A list of user-kept names with add, rename and delete. Used for places and own types. */
export function NameList({ items, emptyText, addLabel, addPlaceholder, onAdd, onRename, onDelete, deleteWarning }: Props) {
  const toast = useToast()
  const [editing, setEditing] = useState<{ id: string; name: string; error?: string } | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; message: string } | null>(null)

  const saveRename = async () => {
    if (!editing) return
    try {
      await onRename(editing.id, editing.name)
      setEditing(null)
    } catch (e) {
      setEditing({ ...editing, error: nameErrorText(e) })
    }
  }

  return (
    <div>
      {items.length === 0 && <p className="empty">{emptyText}</p>}
      {items.map((row) =>
        editing?.id === row.id ? (
          <div key={row.id} className="set" style={{ display: 'block' }}>
            <div className="inline" style={{ marginTop: 0 }}>
              <input
                className="field"
                autoFocus
                value={editing.name}
                aria-label={uk.names.rename}
                onChange={(e) => setEditing({ id: row.id, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveRename()
                  if (e.key === 'Escape') setEditing(null)
                }}
              />
              <button type="button" className="chip on" onClick={() => void saveRename()}>
                {uk.names.save}
              </button>
              <button type="button" className="chip" onClick={() => setEditing(null)}>
                {uk.cancel}
              </button>
            </div>
            {editing.error && <p className="error">{editing.error}</p>}
          </div>
        ) : (
          <div key={row.id} className="set">
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{row.name}</span>
            <span className="row" style={{ flex: 'none' }}>
              <button
                type="button"
                className="ico"
                aria-label={`${uk.names.rename} ${row.name}`}
                onClick={() => setEditing({ id: row.id, name: row.name })}
              >
                ✎
              </button>
              <button
                type="button"
                className="ico"
                aria-label={`${uk.names.remove} ${row.name}`}
                onClick={async () => setDeleting({ id: row.id, message: await deleteWarning(row) })}
              >
                ✕
              </button>
            </span>
          </div>
        ),
      )}
      <div className="wrap" style={{ marginTop: 14 }}>
        <InlineName
          label={addLabel}
          placeholder={addPlaceholder}
          onSubmit={async (name) => {
            await onAdd(name)
          }}
        />
      </div>

      {deleting && (
        <ConfirmDialog
          message={deleting.message}
          confirmLabel={uk.names.remove}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            void attempt(toast, () => onDelete(deleting.id))
            setDeleting(null)
          }}
        />
      )}
    </div>
  )
}
