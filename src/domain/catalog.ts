import type { ColourId, GroupId, Season, WardrobeKind } from './types'

export interface BuiltInType {
  id: string
  group: GroupId
  kinds: WardrobeKind[]
}

export const OTHER_TYPE_ID = 'other'

export const GROUP_ORDER: GroupId[] = [
  'tops',
  'bottoms',
  'dresses',
  'outerwear',
  'shoes',
  'home',
  'underwear',
  'accessories',
  'jewellery',
  'other',
  'own',
]

const BOTH: WardrobeKind[] = ['women', 'men']
const WOMEN: WardrobeKind[] = ['women']

function group(g: GroupId, both: string[], womenOnly: string[] = []): BuiltInType[] {
  return [
    ...both.map((id) => ({ id, group: g, kinds: BOTH })),
    ...womenOnly.map((id) => ({ id, group: g, kinds: WOMEN })),
  ]
}

export const BUILT_IN_TYPES: BuiltInType[] = [
  ...group(
    'tops',
    ['tshirt', 'longsleeve', 'shirt', 'polo', 'hoodie', 'sweatshirt', 'sweater', 'cardigan', 'blazer', 'vest'],
    ['top', 'blouse'],
  ),
  ...group('bottoms', ['jeans', 'trousers', 'shorts', 'joggers'], ['leggings']),
  ...group('dresses', [], ['dress', 'skirt', 'sundress', 'jumpsuit']),
  ...group('outerwear', ['jacket', 'coat', 'puffer', 'raincoat', 'windbreaker', 'gilet']),
  ...group(
    'shoes',
    ['sneakers', 'boots', 'highboots', 'shoes', 'loafers', 'sandals', 'flipflops', 'slippers'],
    ['heels'],
  ),
  ...group('home', ['pyjamas', 'robe', 'homewear']),
  ...group('underwear', ['underpants', 'undershirt', 'socks', 'thermal'], ['bra', 'tights']),
  ...group('accessories', [
    'hat',
    'cap',
    'scarf',
    'gloves',
    'belt',
    'bag',
    'backpack',
    'tie',
    'sunglasses',
    'umbrella',
  ]),
  ...group('jewellery', ['ring', 'chain', 'pendant', 'bracelet', 'watch'], ['earrings', 'brooch']),
  ...group('other', ['sportswear', 'swimwear', OTHER_TYPE_ID]),
]

export function typesFor(kind: WardrobeKind): BuiltInType[] {
  return BUILT_IN_TYPES.filter((t) => t.kinds.includes(kind))
}

export const COLOURS: { id: ColourId; hex: string }[] = [
  { id: 'black', hex: '#1c1c1c' },
  { id: 'white', hex: '#f7f7f5' },
  { id: 'grey', hex: '#8e8e8e' },
  { id: 'beige', hex: '#d8c4a0' },
  { id: 'brown', hex: '#7a4e2d' },
  { id: 'red', hex: '#c8281e' },
  { id: 'orange', hex: '#f08020' },
  { id: 'yellow', hex: '#f2cf2e' },
  { id: 'green', hex: '#3f8f4a' },
  { id: 'blue', hex: '#2f5fbf' },
  { id: 'purple', hex: '#7b3fa8' },
  { id: 'pink', hex: '#ec8fb5' },
]

export const SEASONS: Season[] = ['winter', 'spring', 'summer', 'autumn']
