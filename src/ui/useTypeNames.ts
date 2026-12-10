import { useMemo } from 'react'
import { GROUP_ORDER, typesFor } from '../domain/catalog'
import type { GroupId } from '../domain/types'
import { uk } from '../i18n/uk'
import { useCustomTypes, useSettings } from './hooks'

export interface TypeGroup {
  group: GroupId
  types: { id: string; name: string }[]
}

const builtInNames: Record<string, string> = uk.types

/** Type names and the types on offer: the built-in ones for the current wardrobe kind, then the user's own. */
export function useTypeNames(): { typeName(id: string): string; groups: TypeGroup[] } {
  const settings = useSettings()
  const customTypes = useCustomTypes()

  return useMemo(() => {
    const own = customTypes ?? []
    const ownNames = new Map(own.map((t) => [t.id, t.name]))
    // A saved thing keeps showing its type name even when that type is no longer on offer.
    const typeName = (id: string) => ownNames.get(id) ?? builtInNames[id] ?? uk.types.other
    const offered = typesFor(settings?.kind ?? 'women')
    const groups = GROUP_ORDER.map((group) => ({
      group,
      types:
        group === 'own'
          ? own.map((t) => ({ id: t.id, name: t.name }))
          : offered.filter((t) => t.group === group).map((t) => ({ id: t.id, name: builtInNames[t.id] })),
    })).filter((g) => g.types.length > 0 || g.group === 'own')
    return { typeName, groups }
  }, [settings?.kind, customTypes])
}
