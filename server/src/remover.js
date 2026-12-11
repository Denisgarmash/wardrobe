/**
 * The real remover: the background-removal model, run on the processor.
 * Loaded here and nowhere else, so the rest of the server and its tests need no installed packages.
 *
 * @returns {Promise<import('./app.js').Remover>}
 */
export async function createRemover() {
  const { removeBackground } = await import('@imgly/background-removal-node')
  return {
    async remove(bytes, mime) {
      // "medium" is the best model the package ships with.
      const result = await removeBackground(new Blob([bytes], { type: mime }), {
        model: 'medium',
        output: { format: 'image/png' },
      })
      return Buffer.from(await result.arrayBuffer())
    },
  }
}
