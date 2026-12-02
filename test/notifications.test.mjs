import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import { readFileSync } from 'node:fs'
import { copyFile, mkdtemp, realpath, rm } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { resolveConfig } from '../lib/config.js'
import { createRouter, routeEvent } from '../lib/events.js'

test('short notifications are the default and an explicit long duration still works', () => {
  assert.equal(resolveConfig({}).duration, 'short')
  assert.equal(resolveConfig({ duration: 'unexpected' }).duration, 'short')
  assert.equal(resolveConfig({ duration: 'long' }).duration, 'long')
})

test('a foreground skip does not start the cooldown for the next notification', () => {
  let now = 100
  const router = createRouter({ now: () => now })
  const session = { id: 'test-session' }
  const config = resolveConfig({})
  const results = []
  const logs = []
  const io = {
    send: (_, onResult) => { results.push(onResult) },
    log: (line) => { logs.push(line) },
  }
  const turn = (seq) => {
    routeEvent(router, session, { type: 'turn/end', seq, data: { reason: { kind: 'completed' } } }, config, io)
  }

  turn(1)
  results[0]({ ok: true, skipped: 'foreground' })
  now += 1000
  turn(2)
  assert.equal(results.length, 2)
  results[1]({ ok: true })
  now += 1000
  turn(3)
  assert.equal(results.length, 2)
  assert.match(logs.at(-1), /reason=cooldown/)
})

test('both send paths report PowerShell results and never start a fallback card', async (t) => {
  const tempRoot = await realpath(tmpdir())
  const fixture = await mkdtemp(join(tempRoot, 'dsh-toast-test-'))
  assert.equal(dirname(fixture), tempRoot)
  const modulePath = join(fixture, 'toast.mjs')
  const scriptPath = join(fixture, 'toast.ps1')
  const scripts = []
  const spawnSpy = t.mock.method(childProcess, 'spawn', (_, args) => {
    scripts.push(args[args.indexOf('-File') + 1])
    const taskFile = args[args.indexOf('-TaskFile') + 1]
    assert.equal(dirname(taskFile), join(fixture, 'dsh-win-approval-notify'))
    const task = JSON.parse(readFileSync(taskFile, 'utf8'))
    assert.equal(task.duration, 'short')
    const code = Number(task.title)
    const child = new EventEmitter()
    child.unref = () => {}
    queueMicrotask(() => {
      child.emit('exit', code, null)
      child.emit('close', code, null)
    })
    return child
  })
  syncBuiltinESMExports()
  t.after(async () => {
    spawnSpy.mock.restore()
    syncBuiltinESMExports()
    await rm(fixture, { recursive: true, force: true, maxRetries: 3 })
  })

  await copyFile(new URL('../lib/toast.js', import.meta.url), modulePath)
  // The transport captures its task directory at import time.
  const tempVariable = process.platform === 'win32' ? 'TEMP' : 'TMPDIR'
  const previousTemp = process.env[tempVariable]
  process.env[tempVariable] = fixture
  let transport
  try {
    transport = await import(pathToFileURL(modulePath))
  } finally {
    if (previousTemp === undefined) delete process.env[tempVariable]
    else process.env[tempVariable] = previousTemp
  }
  const { sendAndWait, spawnToast } = transport
  const config = resolveConfig({})
  const logs = []
  const log = (line) => { logs.push(line) }
  const payload = (code) => ({ title: String(code), body: 'Synthetic', scene: 'test' })

  assert.deepEqual(await sendAndWait(config, payload(0), log), { ok: true })
  assert.deepEqual(await sendAndWait(config, payload(10), log), { ok: true, skipped: 'foreground' })
  assert.deepEqual(await sendAndWait(config, payload(2), log), { ok: false, error: 'exit 2' })
  let liveResult
  const child = spawnToast(config, payload(2), log, (result) => { liveResult = result })
  assert.deepEqual(await once(child, 'close'), [2, null])
  assert.deepEqual(liveResult, { ok: false, error: 'exit 2' })
  assert.equal(logs.filter((line) => line.includes('toast failed')).length, 2)
  assert.deepEqual(scripts, [scriptPath, scriptPath, scriptPath, scriptPath])
})
