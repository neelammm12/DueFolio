import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApplication } from './index.js'

const firstAccount = { email: 'owner@example.com', password: 'test-password-42' }
const secondAccount = { email: 'client@example.com', password: 'another-password-84' }

async function startServer(options) {
  const server = createApplication({ dbPath: ':memory:', ...options })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port

  return {
    async request(path, { method = 'GET', body, cookie, origin = base } = {}) {
      const headers = {}
      if (method !== 'GET' && origin) headers.Origin = origin
      if (cookie) headers.Cookie = cookie
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      return fetch(base + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      })
    },
    close() {
      return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    },
  }
}

function sessionCookie(response) {
  const cookie = response.headers.get('set-cookie')
  assert.match(cookie, /; HttpOnly; SameSite=Lax/)
  return cookie.split(';')[0]
}

test('creates accounts, protects cross-origin writes and isolates workspaces with revision checks', async t => {
  const app = await startServer()
  t.after(() => app.close())
  const guest = await app.request('/api/session')
  assert.deepEqual(await guest.json(), { user: null })
  assert.equal(guest.headers.get('cache-control'), 'no-store')
  assert.equal((await app.request('/api/signup', {
    method: 'POST', body: firstAccount, origin: 'https://unrelated.example',
  })).status, 403)
  assert.equal((await app.request('/api/signup', {
    method: 'POST', body: firstAccount, origin: null,
  })).status, 403)
  assert.equal((await app.request('/api/signup', {
    method: 'POST', body: { ...firstAccount, password: 'short' },
  })).status, 400)
  assert.equal((await app.request('/api/signup', {
    method: 'POST', body: { ...firstAccount, password: 'a'.repeat(9000) },
  })).status, 413)
  assert.equal((await app.request('/api/workspace', {
    method: 'PUT', body: { revision: 0 },
  })).status, 401)

  const signup = await app.request('/api/signup', { method: 'POST', body: firstAccount })
  assert.equal(signup.status, 201)
  const cookie = sessionCookie(signup)
  const first = await signup.json()
  assert.deepEqual(first.user, { email: firstAccount.email })
  assert.equal(first.revision, 0)
  assert.equal(first.workspace.documents.length, 0)

  const workspace = first.workspace
  workspace.settings.businessName = 'First Workspace'
  const write = await app.request('/api/workspace', {
    method: 'PUT', cookie, body: { workspace, revision: 0 },
  })
  assert.equal(write.status, 200)
  assert.equal((await write.json()).revision, 1)
  const stale = await app.request('/api/workspace', {
    method: 'PUT', cookie, body: { workspace, revision: 0 },
  })
  assert.equal(stale.status, 409)
  const latest = await stale.json()
  assert.equal(latest.revision, 1)
  assert.equal(latest.workspace.settings.businessName, 'First Workspace')
  assert.equal((await app.request('/api/workspace', {
    method: 'PUT', cookie, body: { workspace: {}, revision: 1 },
  })).status, 400)

  const secondSignup = await app.request('/api/signup', { method: 'POST', body: secondAccount })
  assert.equal(secondSignup.status, 201)
  const second = await app.request('/api/session', { cookie: sessionCookie(secondSignup) })
  assert.equal((await second.json()).workspace.settings.businessName, '')

  const logout = await app.request('/api/logout', { method: 'POST', cookie })
  assert.equal(logout.status, 200)
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
  assert.deepEqual(await (await app.request('/api/session', { cookie })).json(), { user: null })
})

test('changes a password and revokes other sessions', async t => {
  const app = await startServer()
  t.after(() => app.close())
  const signup = await app.request('/api/signup', { method: 'POST', body: firstAccount })
  assert.equal(signup.status, 201)
  const currentCookie = sessionCookie(signup)
  const login = await app.request('/api/login', { method: 'POST', body: firstAccount })
  assert.equal(login.status, 200)
  const oldCookie = sessionCookie(login)
  assert.notEqual(currentCookie, oldCookie)
  const changed = await app.request('/api/password', {
    method: 'POST',
    cookie: currentCookie,
    body: { currentPassword: firstAccount.password, newPassword: secondAccount.password },
  })
  assert.equal(changed.status, 200)
  assert.deepEqual(await changed.json(), { ok: true })
  assert.deepEqual(await (await app.request('/api/session', { cookie: oldCookie })).json(), { user: null })
  assert.deepEqual((await (await app.request('/api/session', { cookie: currentCookie })).json()).user, { email: firstAccount.email })
  assert.equal((await app.request('/api/login', { method: 'POST', body: firstAccount })).status, 401)
  assert.equal((await app.request('/api/login', {
    method: 'POST', body: { email: firstAccount.email, password: secondAccount.password },
  })).status, 200)
})

test('keeps saved accounts and workspaces after a restart and can disable new signups', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'duefolio-server-test-'))
  const dbPath = join(directory, 'accounts.sqlite')
  const clientDirectory = join(directory, 'client')
  const indexFile = join(clientDirectory, 'index.html')
  await mkdir(clientDirectory)
  await writeFile(indexFile, '<!doctype html><title>Duefolio test</title>')
  let app
  try {
    assert.throws(() => createApplication({ dbPath, clientDirectory: directory }), /outside the public client build/)
    app = await startServer({ dbPath, clientDirectory })
    const page = await app.request('/')
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.match(await page.text(), /<title>Duefolio test<\/title>/)
    const signup = await app.request('/api/signup', { method: 'POST', body: firstAccount })
    assert.equal(signup.status, 201)
    const cookie = sessionCookie(signup)
    const { workspace } = await signup.json()
    workspace.settings.businessName = 'Persistent Workspace'
    const update = await app.request('/api/workspace', {
      method: 'PUT', cookie, body: { workspace, revision: 0 },
    })
    assert.equal(update.status, 200)
    await app.close()
    app = undefined
    app = await startServer({ dbPath, clientDirectory, allowSignup: false })
    const session = await app.request('/api/session', { cookie })
    assert.equal((await session.json()).workspace.settings.businessName, 'Persistent Workspace')
    assert.equal((await app.request('/api/signup', { method: 'POST', body: secondAccount })).status, 403)
  } finally {
    if (app) await app.close()
    for (const file of [indexFile, dbPath, dbPath + '-shm', dbPath + '-wal']) {
      await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error })
    }
    await rmdir(clientDirectory)
    await rmdir(directory)
  }
})
