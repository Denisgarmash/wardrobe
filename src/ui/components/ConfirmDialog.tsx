import { useEffect, useId } from 'react'
import { uk } from '../../i18n/uk'

interface Props {
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** A small "are you sure" for actions that cannot be undone. Starts on "cancel"; Escape cancels. */
export function ConfirmDialog({ message, confirmLabel, onConfirm, onCancel }: Props) {
  const titleId = useId()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div className="overlay" onClick={onCancel}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <p id={titleId}>{message}</p>
        <div className="row">
          <button type="button" className="btn sec" autoFocus onClick={onCancel}>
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
