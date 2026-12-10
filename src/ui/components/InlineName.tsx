import { useState } from 'react'
import { uk } from '../../i18n/uk'
import { nameErrorText } from '../nameError'

interface Props {
  /** The text on the chip that opens the field. */
  label: string
  placeholder: string
  /** Rejects with Error('empty-name') or Error('duplicate-name') when the name cannot be used. */
  onSubmit: (name: string) => Promise<void>
  /** Told what is in the field as the user types, and an empty string when they cancel. */
  onDraft?: (name: string) => void
}

/** A dashed chip that turns into a small text field for typing a new name in place. */
export function InlineName({ label, placeholder, onSubmit, onDraft }: Props) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()

  if (!open) {
    return (
      <button type="button" className="chip dashed" onClick={() => setOpen(true)}>
        {label}
      </button>
    )
  }

  const reset = () => {
    setOpen(false)
    setName('')
    setError(undefined)
  }

  const close = () => {
    reset()
    onDraft?.('')
  }

  const submit = async () => {
    try {
      await onSubmit(name)
      reset()
    } catch (e) {
      setError(nameErrorText(e))
    }
  }

  return (
    <div style={{ width: '100%' }}>
      <div className="inline">
        <input
          className="field"
          autoFocus
          value={name}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setName(e.target.value)
            onDraft?.(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submit()
            }
            if (e.key === 'Escape') close()
          }}
        />
        <button type="button" className="chip on" onClick={() => void submit()}>
          {uk.add.confirmName}
        </button>
        <button type="button" className="chip" onClick={close}>
          {uk.cancel}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
