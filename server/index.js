import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { open } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createWorkspace, readBackup } from '../client/src/workspace-data.js'
import { openStore } from './database.js'

const defaultClientDirectory = fileURLToPath(new URL('../client/dist/', import.meta.url))
const defaultDbPath = fileURLToPath(new URL('./data/duefolio.sqlite', import.meta.url))
const sessionLengthMs = 14 * 24 * 60 * 60 * 1000
const authWindowMs = 10 * 60 * 1000
const authLimit = 12
const authKeysMax = 2000
const workspaceLimit = 2 * 1024 * 1024
const credentialsLimit = 8 * 1024
const kdf = promisify(scrypt)
const kdfOptions = { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 ** 2 }
const dummySalt = randomBytes(16)
const dummyHash = randomBytes(32)

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
}

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

function json(response, status, payload, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  })
  response.end(JSON.stringify(payload))
}

async function readJson(request, limit) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Use a JSON request body.')
  }

  const bodyTooLarge = () => {
    request.resume()
    return new HttpError(413, 'The request is too large.', { Connection: 'close' })
  }
  if (Number(request.headers['content-length']) > limit) throw bodyTooLarge()
  const chunks = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) throw bodyTooLarge()
    chunks.push(chunk)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'The request contains invalid JSON.')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Provide a JSON object.')
  }
  return value
}

function readCredentials(input, signup) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  if (email.length > 254 || /[\x00-\x1f\x7f]/.test(email) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }
  validatePassword(input.password, signup)
  return { email, password: input.password }
}

function validatePassword(password, isNew) {
  if (typeof password !== 'string' || !password.length || password.length > 128 || (isNew && password.length < 12)) {
    throw new HttpError(400, isNew ? 'Use a password with 12 to 128 characters.' : 'Enter your password.')
  }
}

function makeSession() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: digestToken(token), expiresAt: Date.now() + sessionLengthMs }
}

function digestToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function readCookie(request, name) {
  const prefix = name + '='
  const cookie = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))
  const token = cookie?.slice(prefix.length) || ''
  return /^[\w-]{43}$/.test(token) ? digestToken(token) : undefined
}

function accountResponse(account) {
  return {
    user: { email: account.email },
    workspace: JSON.parse(account.workspace),
    revision: account.revision,
  }
}

function validateOrigin(request, publicOrigin) {
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'This request must come from Duefolio.')
  }
  const host = request.headers.host
  const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host ?? '')
  const expectedOrigin = publicOrigin ?? (loopbackHost ? 'http://' + host.toLowerCase() : null)
  if (!expectedOrigin || request.headers.origin !== expectedOrigin) {
    throw new HttpError(403, 'This request must come from Duefolio.')
  }
}

function normalizeOrigin(value) {
  if (!value) return undefined
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.href !== url.origin + '/') {
    throw new Error('DUEFOLIO_PUBLIC_ORIGIN must be an HTTP or HTTPS origin without a path.')
  }
  return url.origin
}

function allowAuthentication(attempts, key, limit = authLimit) {
  const now = Date.now()
  if (attempts.size >= authKeysMax) {
    for (const [entry, attempt] of attempts) if (attempt.expiresAt <= now) attempts.delete(entry)
    if (!attempts.has(key) && attempts.size >= authKeysMax) {
      throw new HttpError(429, 'Too many attempts. Try again in a few minutes.', { 'Retry-After': 60 })
    }
  }
  let attempt = attempts.get(key)
  if (!attempt || attempt.expiresAt <= now) {
    attempt = { count: 0, expiresAt: now + authWindowMs }
    attempts.set(key, attempt)
  }
  if (attempt.count >= limit) {
    throw new HttpError(429, 'Too many attempts. Try again in a few minutes.', {
      'Retry-After': Math.ceil((attempt.expiresAt - now) / 1000),
    })
  }
  attempt.count += 1
}

function resolveStaticPath(directory, path) {
  let pathname
  try {
    pathname = decodeURIComponent(path)
  } catch {
    throw new HttpError(400, 'Invalid page address.')
  }
  if (!pathname.startsWith('/') || /[\\:\0]/.test(pathname) || pathname.split('/').some(part => part.startsWith('.'))) {
    throw new HttpError(404, 'Page unavailable.')
  }
  const file = resolve(directory, '.' + pathname)
  if (file !== directory && !file.startsWith(directory + sep)) {
    throw new HttpError(404, 'Page unavailable.')
  }
  return file
}

async function sendFile(request, response, file, immutable = false) {
  let handle
  try {
    handle = await open(file, 'r')
    const stat = await handle.stat()
    if (!stat.isFile() || response.destroyed) {
      await handle.close()
      return response.destroyed
    }
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (request.method === 'HEAD') {
      await handle.close()
      response.end()
    } else {
      const stream = handle.createReadStream()
      stream.once('error', error => response.destroy(error))
      response.once('close', () => stream.destroy())
      stream.pipe(response)
    }
    return true
  } catch (error) {
    if (handle) await handle.close()
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR') return false
    throw error
  }
}

const apiMethods = {
  '/api/session': 'GET',
  '/api/signup': 'POST',
  '/api/login': 'POST',
  '/api/logout': 'POST',
  '/api/workspace': 'PUT',
  '/api/password': 'POST',
}

export function createApplication({
  dbPath = defaultDbPath,
  clientDirectory = defaultClientDirectory,
  publicOrigin,
  secureCookies = false,
  allowSignup = true,
} = {}) {
  const origin = normalizeOrigin(publicOrigin)
  const directory = resolve(clientDirectory)
  const databasePath = dbPath === ':memory:' ? dbPath : resolve(dbPath)
  const relativeDbPath = relative(directory, databasePath)
  if (databasePath !== ':memory:' && !isAbsolute(relativeDbPath) && relativeDbPath.split(sep)[0] !== '..') {
    throw new Error('Store the Duefolio database outside the public client build.')
  }
  if (origin?.startsWith('https:') && !secureCookies) {
    throw new Error('Enable secure cookies when DUEFOLIO_PUBLIC_ORIGIN uses HTTPS.')
  }
  if (secureCookies && !origin?.startsWith('https:')) {
    throw new Error('Set an HTTPS DUEFOLIO_PUBLIC_ORIGIN when enabling secure cookies.')
  }
  const store = openStore(databasePath)
  const cookieName = secureCookies ? '__Host-duefolio_session' : 'duefolio_session'
  const attempts = new Map()
  let activeDerivations = 0

  async function hashPassword(password, salt) {
    if (activeDerivations >= 4) {
      throw new HttpError(429, 'Sign-in is busy. Try again in a moment.', { 'Retry-After': 5 })
    }
    activeDerivations += 1
    try {
      return await kdf(password, salt, 32, kdfOptions)
    } finally {
      activeDerivations -= 1
    }
  }

  async function passwordMatches(password, account) {
    const hash = await hashPassword(password, account ? Buffer.from(account.password_salt, 'hex') : dummySalt)
    return timingSafeEqual(hash, account ? Buffer.from(account.password_hash, 'hex') : dummyHash) && Boolean(account)
  }

  function sessionCookie(token = '', maxAge = 0) {
    return cookieName + '=' + token + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; SameSite=Lax' + (secureCookies ? '; Secure' : '')
  }

  function sessionHeaders(session) {
    return { 'Set-Cookie': sessionCookie(session.token, sessionLengthMs / 1000) }
  }

  async function handleAuth(request, response, signup, tokenHash) {
    if (signup && !allowSignup) throw new HttpError(403, 'New accounts are disabled on this server.')
    allowAuthentication(attempts, 'ip:' + request.socket.remoteAddress, 60)
    const { email, password } = readCredentials(await readJson(request, credentialsLimit), signup)
    allowAuthentication(attempts, 'account:' + email)
    const session = makeSession()
    if (signup) {
      const salt = randomBytes(16)
      const hash = await hashPassword(password, salt)
      const workspace = JSON.stringify(createWorkspace(false))
      const account = { id: randomUUID(), email, salt: salt.toString('hex'), hash: hash.toString('hex'), workspace }
      if (!store.register(account, session, tokenHash)) {
        throw new HttpError(409, 'An account already uses this email address.')
      }
      attempts.delete('account:' + email)
      return json(response, 201, accountResponse({ ...account, revision: 0 }), sessionHeaders(session))
    }

    const account = store.account(email)
    if (!await passwordMatches(password, account) || !store.login(account, session, tokenHash)) {
      throw new HttpError(401, 'Email or password is incorrect.')
    }
    attempts.delete('account:' + email)
    return json(response, 200, accountResponse(store.session(session.hash)), sessionHeaders(session))
  }

  async function handlePassword(request, response, account) {
    allowAuthentication(attempts, 'password:' + account.id, 8)
    const input = await readJson(request, credentialsLimit)
    validatePassword(input.currentPassword, false)
    validatePassword(input.newPassword, true)
    if (!await passwordMatches(input.currentPassword, account)) {
      throw new HttpError(401, 'Your current password is incorrect.')
    }
    const salt = randomBytes(16)
    const hash = await hashPassword(input.newPassword, salt)
    if (!store.changePassword(account, salt.toString('hex'), hash.toString('hex'))) {
      throw new HttpError(409, 'Your session changed. Sign in again and retry.')
    }
    attempts.delete('password:' + account.id)
    return json(response, 200, { ok: true })
  }

  async function updateWorkspace(request, response, tokenHash) {
    const input = await readJson(request, workspaceLimit)
    const account = store.session(tokenHash)
    if (!account) throw new HttpError(401, 'Sign in to access this workspace.')
    if (!Number.isSafeInteger(input.revision) || input.revision < 0 || input.revision >= Number.MAX_SAFE_INTEGER) {
      throw new HttpError(400, 'Provide the workspace revision.')
    }
    let workspace
    try {
      workspace = readBackup(JSON.stringify(input.workspace))
    } catch {
      throw new HttpError(400, 'The workspace format is invalid.')
    }
    if (!store.updateWorkspace(account, JSON.stringify(workspace), input.revision)) {
      const latest = store.session(tokenHash)
      if (!latest) throw new HttpError(401, 'Sign in to access this workspace.')
      return json(response, 409, {
        error: 'This workspace was updated in another tab. Review the latest changes and try again.',
        workspace: JSON.parse(latest.workspace),
        revision: latest.revision,
      })
    }
    return json(response, 200, { workspace, revision: input.revision + 1 })
  }

  async function handleApi(request, response, path) {
    const method = Object.hasOwn(apiMethods, path) ? apiMethods[path] : undefined
    if (!method) throw new HttpError(404, 'Unknown API endpoint.')
    if (request.method !== method) throw new HttpError(405, 'This method is unavailable.', { Allow: method })
    if (method !== 'GET') validateOrigin(request, origin)
    const tokenHash = readCookie(request, cookieName)
    if (path === '/api/signup' || path === '/api/login') {
      return handleAuth(request, response, path === '/api/signup', tokenHash)
    }
    if (path === '/api/logout') {
      store.logout(tokenHash)
      return json(response, 200, { user: null }, { 'Set-Cookie': sessionCookie() })
    }
    if (path === '/api/workspace') {
      if (!store.session(tokenHash)) throw new HttpError(401, 'Sign in to access this workspace.')
      return updateWorkspace(request, response, tokenHash)
    }
    const account = store.session(tokenHash)
    if (path === '/api/session') return json(response, 200, account ? accountResponse(account) : { user: null })
    if (!account) throw new HttpError(401, 'Sign in to manage your account.')
    return handlePassword(request, response, account)
  }

  async function handleRequest(request, response) {
    for (const [header, value] of Object.entries(securityHeaders)) response.setHeader(header, value)
    if (secureCookies) response.setHeader('Strict-Transport-Security', 'max-age=31536000')
    const path = request.url.split('?')[0]
    try {
      if (path === '/api' || path.startsWith('/api/')) {
        await handleApi(request, response, path)
        return
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        throw new HttpError(405, 'This method is unavailable.', { Allow: 'GET, HEAD' })
      }
      const index = resolve(directory, 'index.html')
      const requestedFile = path === '/' ? index : resolveStaticPath(directory, path)
      if (await sendFile(request, response, requestedFile, path.startsWith('/assets/'))) return
      if (!extname(path) && path !== '/' && request.headers.accept?.includes('text/html')) {
        if (await sendFile(request, response, index)) return
      }
      if (path === '/') throw new HttpError(503, 'Build the client before starting Duefolio.')
      throw new HttpError(404, 'Page unavailable.')
    } catch (error) {
      if (response.destroyed) return
      if (response.headersSent) {
        response.destroy()
        return
      }
      if (error instanceof HttpError) {
        json(response, error.status, { error: error.message }, error.headers)
      } else {
        console.error('Duefolio request failed:', error)
        json(response, 500, { error: 'Duefolio could not complete the request. Try again.' })
      }
    }
  }

  const server = createServer({ requestTimeout: 20000, headersTimeout: 10000, maxHeaderSize: 16384 }, handleRequest)
  server.once('close', () => store.close())
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 5173)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.')
  if (!['localhost', '127.0.0.1', '::1'].includes(host) && !process.env.DUEFOLIO_PUBLIC_ORIGIN) {
    throw new Error('Set DUEFOLIO_PUBLIC_ORIGIN before binding Duefolio to a non-loopback host.')
  }

  const server = createApplication({
    dbPath: process.env.DUEFOLIO_DB_PATH || defaultDbPath,
    publicOrigin: process.env.DUEFOLIO_PUBLIC_ORIGIN,
    secureCookies: process.env.DUEFOLIO_SECURE_COOKIES === '1',
    allowSignup: process.env.DUEFOLIO_ALLOW_SIGNUP !== '0',
  })
  server.listen(port, host, () => {
    const displayHost = host.includes(':') ? '[' + host + ']' : host
    console.log('Duefolio is running at http://' + displayHost + ':' + port + '/')
  })
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => process.exit(0)))
  }
}
