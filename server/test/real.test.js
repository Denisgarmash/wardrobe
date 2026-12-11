// Runs the real model. Skipped where the packages are not installed (CI installs nothing for the server).
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { sniff } from '../src/app.js'
import { createRemover } from '../src/remover.js'

const installed = existsSync(new URL('../node_modules/@imgly/background-removal-node/package.json', import.meta.url))
const photo = new URL('../../e2e/fixtures/big.jpg', import.meta.url)

test('the real model turns a JPEG and a WebP photo into a PNG with transparency', { skip: !installed }, async () => {
  const { default: sharp } = await import('sharp')
  const jpeg = await sharp(await readFile(photo)).resize(1280).jpeg().toBuffer()
  const webp = await sharp(jpeg).webp().toBuffer()
  const remover = await createRemover()
  for (const [bytes, mime] of [[jpeg, 'image/jpeg'], [webp, 'image/webp']]) {
    const out = await remover.remove(bytes, mime)
    assert.equal(sniff(out), 'image/png', mime)
    const { width, height, channels } = await sharp(out).metadata()
    assert.deepEqual({ width, height, channels }, { width: 1280, height: 960, channels: 4 }, mime)
    // The corner is background, the middle is the thing.
    const { data } = await sharp(out).raw().toBuffer({ resolveWithObject: true })
    assert.equal(data[3], 0, `${mime}: corner is transparent`)
    assert.ok(data[(480 * 1280 + 640) * 4 + 3] > 240, `${mime}: middle is kept`)
  }
})

test('the size read from the first bytes matches real JPEG, PNG and WebP files', { skip: !installed }, async () => {
  const { default: sharp } = await import('sharp')
  const { dimensions } = await import('../src/size.js')
  const picture = () => sharp({ create: { width: 123, height: 45, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 0.5 } } })
  const want = { width: 123, height: 45 }
  assert.deepEqual(dimensions(await picture().jpeg().toBuffer()), want)
  assert.deepEqual(dimensions(await picture().jpeg({ progressive: true }).toBuffer()), want)
  assert.deepEqual(dimensions(await picture().png().toBuffer()), want)
  assert.deepEqual(dimensions(await picture().webp().toBuffer()), want)
  assert.deepEqual(dimensions(await picture().webp({ lossless: true }).toBuffer()), want)
  assert.deepEqual(dimensions(await picture().removeAlpha().webp().toBuffer()), want)
})
