import { uk } from '../../i18n/uk'

interface Props {
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** A small "are you sure" for actions that cannot be undone. */
export function ConfirmDialog({ message, confirmLabel, onConfirm, onCancel }: Props) {
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <p>{message}</p>
        <div className="row">
          <button type="button" className="btn sec" onClick={onCancel}>
            {uk.cancel}
          </button>
          <button type="button" className="btn del" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
