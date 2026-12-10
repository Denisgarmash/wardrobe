import { useState } from 'react'
import { Link } from 'react-router'
import { deleteItemForever, restoreItem } from '../../db/items'
import { uk } from '../../i18n/uk'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PhotoTile } from '../components/PhotoTile'
import { useItems } from '../hooks'
import { useToast } from '../toast'
import { useTypeNames } from '../useTypeNames'

export function Discarded() {
  const items = useItems('discarded')
  const { typeName } = useTypeNames()
  const toast = useToast()
  const [deleting, setDeleting] = useState<string | null>(null)

  if (!items) return null

  return (
    <main className="screen">
      <header className="bar">
        <Link className="ico" to="/settings" aria-label={uk.back}>
          ←
        </Link>
        <h1>{uk.discarded.title}</h1>
        <span style={{ width: 38 }} />
      </header>

      {items.length === 0 && <p className="empty">{uk.discarded.empty}</p>}

      <div className="list">
        {items.map((item) => (
          <div key={item.id} className="list-row">
            <Link to={`/item/${item.id}`} className="list-photo" aria-label={typeName(item.typeId)}>
              <PhotoTile itemId={item.id} />
            </Link>
            <div className="list-body">
              <div className="t">{typeName(item.typeId)}</div>
              <div className="wrap">
                <button
                  type="button"
                  className="chip on"
                  onClick={() => {
                    void restoreItem(item.id)
                    toast.show(uk.discarded.restored)
                  }}
                >
                  {uk.discarded.restore}
                </button>
                <button type="button" className="chip" onClick={() => setDeleting(item.id)}>
                  {uk.discarded.deleteForever}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {deleting && (
        <ConfirmDialog
          message={uk.discarded.confirm}
          confirmLabel={uk.discarded.deleteForever}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            void deleteItemForever(deleting)
            setDeleting(null)
          }}
        />
      )}
    </main>
  )
}
