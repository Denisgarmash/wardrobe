import { addCustomType } from '../db/customTypes'
import { addPlace } from '../db/places'
import type { ItemFormValue } from './itemForm'

/**
 * Turns a new place or own type that was typed but not confirmed into a real one, so tapping "save"
 * with text still in the field keeps what the user typed. What was typed last wins over an earlier choice.
 */
export async function resolveDrafts(form: ItemFormValue): Promise<ItemFormValue> {
  let next = form
  if (form.typeDraft?.trim()) {
    next = { ...next, typeId: (await addCustomType(form.typeDraft)).id, typeDraft: undefined }
  }
  if (form.placeDraft?.trim()) {
    next = { ...next, placeId: (await addPlace(form.placeDraft)).id, placeDraft: undefined }
  }
  return next
}
