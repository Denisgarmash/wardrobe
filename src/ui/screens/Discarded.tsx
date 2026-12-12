import { Loading } from '../components/Loading'
import { useState } from 'react'
import { Link } from 'react-router'
import { SubScreen } from '../components/SubScreen'
import { deleteItemForever, restoreItem } from '../../db/items'
import { uk } from '../../i18n/uk'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PhotoTile } from '../components/PhotoTile'
import { showsCutout, tileBackdrop } from '../backdrop'
import { useItems } from '../hooks'
import { attempt } from '../attempt'
import { useToast } from '../toast'
import { useTypeNames } from '../useTypeNames'

export function Discarded() {
  const items = useItems('discarded')
  const { typeName } = useTypeNames()
  const toast = useToast()
  const [deleting, setDeleting] = useState<string | null>(null)

  if (!items) return <Loading />

  return (
    <SubScreen title={uk.discarded.title} back="/settings">

      {items.length === 0 && <p className="empty">{uk.discarded.empty}</p>}

      <div className="list">
        {items.map((item) => (
          <div key={item.id} className="list-row">
            <Link to={`/item/${item.id}`} className="list-photo" aria-label={typeName(item.typeId)}>
              <PhotoTile itemId={item.id} backdrop={tileBackdrop(item)} cutout={showsCutout(item)} />
            </Link>
            <div className="list-body">
              <div className="t">{typeName(item.typeId)}</div>
              <div className="wrap">
                <button
                  type="button"
                  className="chip on"
                  onClick={async () => {
                    if (await attempt(toast, () => restoreItem(item.id))) toast.show(uk.discarded.restored)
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
            void attempt(toast, () => deleteItemForever(deleting))
            setDeleting(null)
          }}
        />
      )}
    </SubScreen>
  )
}
