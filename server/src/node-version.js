export const MIN_NODE = 22

/**
 * What to tell the owner when Node.js is too old for the server, or undefined when it is fine.
 *
 * @param {string} version as in process.versions.node
 */
export function nodeProblem(version) {
  if (Number(version.split('.')[0]) >= MIN_NODE) return undefined
  return `Встановлено Node.js ${version}, а серверу потрібна версія ${MIN_NODE} або новіша. Постав свіжу LTS-версію з https://nodejs.org і запусти ще раз.`
}
