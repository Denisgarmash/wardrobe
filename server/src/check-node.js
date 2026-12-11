// Imported first by index.js: stops with plain words before anything a too-old Node.js lacks is used.
import { nodeProblem } from './node-version.js'

const problem = nodeProblem(process.versions.node)
if (problem) {
  console.error(`\n[помилка] ${problem}\n`)
  process.exit(1)
}
