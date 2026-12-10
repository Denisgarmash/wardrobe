export function normaliseName(s: string): string {
  return s.trim().replace(/\s+/g, ' ')
}

export function sameName(a: string, b: string): boolean {
  return normaliseName(a).toLocaleLowerCase('uk') === normaliseName(b).toLocaleLowerCase('uk')
}
