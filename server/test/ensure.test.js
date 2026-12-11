import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { X509Certificate } from 'node:crypto'
import { ensureCertificate } from '../src/cert.js'

const pem = await readFile(new URL('./fixtures/test-cert.pem', import.meta.url), 'utf8')
const expires = new X509Certificate(pem).validToDate.getTime()
const DAY = 24 * 60 * 60 * 1000

/** A pretend disk and a pretend lego. */
function world({ cert, legoWrites, legoFails }) {
  const state = { cert, runs: 0, warnings: [] }
  return {
    state,
    deps: {
      read: async () => (state.cert ? { cert: state.cert, key: 'the-key' } : undefined),
      renew: async () => {
        state.runs++
        if (legoFails) throw new Error('lego said no')
        if (legoWrites) state.cert = legoWrites
      },
      warn: (line) => state.warnings.push(line),
    },
  }
}

test('a certificate with plenty of time left is used as it is', async () => {
  const { state, deps } = world({ cert: pem })
  const got = await ensureCertificate({ ...deps, now: expires - 60 * DAY })
  assert.deepEqual(got, { cert: pem, key: 'the-key' })
  assert.equal(state.runs, 0)
})

test('with no certificate yet, one is asked for and then used', async () => {
  const { state, deps } = world({ cert: undefined, legoWrites: pem })
  const got = await ensureCertificate({ ...deps, now: expires - 60 * DAY })
  assert.equal(got.cert, pem)
  assert.equal(state.runs, 1)
})

test('a certificate that runs out soon is renewed', async () => {
  const { state, deps } = world({ cert: pem, legoWrites: pem })
  await ensureCertificate({ ...deps, now: expires - 10 * DAY })
  assert.equal(state.runs, 1)
})

test('when renewal fails but the certificate still works, the server starts with a warning', async () => {
  const { state, deps } = world({ cert: pem, legoFails: true })
  const got = await ensureCertificate({ ...deps, now: expires - 10 * DAY })
  assert.equal(got.cert, pem)
  assert.equal(state.warnings.length, 1)
  assert.match(state.warnings[0], /10/)
})

test('with no certificate and a failed request, the start stops with the reason', async () => {
  const { deps } = world({ cert: undefined, legoFails: true })
  await assert.rejects(ensureCertificate({ ...deps, now: expires - 60 * DAY }), /lego said no/)
})

test('a certificate that has run out and cannot be renewed stops the start', async () => {
  const { deps } = world({ cert: pem, legoFails: true })
  await assert.rejects(ensureCertificate({ ...deps, now: expires + DAY }), /lego said no/)
})

test('a request that reports success but leaves no certificate stops the start', async () => {
  const { deps } = world({ cert: undefined })
  await assert.rejects(ensureCertificate({ ...deps, now: expires - 60 * DAY }), /certificate/i)
})
