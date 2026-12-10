const KB = 1024
const MB = KB * 1024
const GB = MB * 1024

/** "300 КБ", "96 МБ", "1,5 ГБ". */
export function formatBytes(n: number): string {
  if (n >= GB) return `${(n / GB).toFixed(1).replace('.', ',')} ГБ`
  if (n >= MB) return `${Math.round(n / MB)} МБ`
  return `${Math.round(n / KB)} КБ`
}
