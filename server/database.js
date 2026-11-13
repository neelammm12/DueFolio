import { mkdirSync, closeSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openStore(path) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    closeSync(openSync(path, 'a', 0o600))
  }
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      workspace TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  `)

  const findAccount = db.prepare('SELECT id, email, password_salt, password_hash FROM accounts WHERE email = ?')
  const findPasswordHash = db.prepare('SELECT password_hash FROM accounts WHERE id = ?')
  const addAccount = db.prepare(`
    INSERT INTO accounts (id, email, password_salt, password_hash, workspace)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING
  `)
  const findSession = db.prepare(`
    SELECT accounts.*, sessions.token_hash
    FROM sessions JOIN accounts ON accounts.id = sessions.account_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `)
  const addSession = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const purgeSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?')
  const revokeOtherSessions = db.prepare('DELETE FROM sessions WHERE account_id = ? AND token_hash <> ?')
  const updateWorkspace = db.prepare(`
    UPDATE accounts SET workspace = ?, revision = revision + 1
    WHERE id = ? AND revision = ? AND EXISTS (
      SELECT 1 FROM sessions WHERE token_hash = ? AND account_id = accounts.id AND expires_at > ?
    )
  `)
  const changePassword = db.prepare(`
    UPDATE accounts SET password_salt = ?, password_hash = ? WHERE id = ? AND password_hash = ?
  `)

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function startSession(accountId, tokenHash, expiresAt, previousTokenHash) {
    purgeSessions.run(Date.now())
    if (previousTokenHash) removeSession.run(previousTokenHash)
    addSession.run(tokenHash, accountId, expiresAt)
  }

  return {
    account(email) {
      return findAccount.get(email)
    },
    session(tokenHash) {
      return tokenHash ? findSession.get(tokenHash, Date.now()) : undefined
    },
    register(account, session, previousTokenHash) {
      return transaction(() => {
        const result = addAccount.run(account.id, account.email, account.salt, account.hash, account.workspace)
        if (!result.changes) return false
        startSession(account.id, session.hash, session.expiresAt, previousTokenHash)
        return true
      })
    },
    login(account, session, previousTokenHash) {
      return transaction(() => {
        if (findPasswordHash.get(account.id)?.password_hash !== account.password_hash) return false
        startSession(account.id, session.hash, session.expiresAt, previousTokenHash)
        return true
      })
    },
    logout(tokenHash) {
      if (tokenHash) removeSession.run(tokenHash)
    },
    updateWorkspace(account, workspace, revision) {
      return updateWorkspace.run(workspace, account.id, revision, account.token_hash, Date.now()).changes > 0
    },
    changePassword(account, salt, hash) {
      return transaction(() => {
        const activeSession = findSession.get(account.token_hash, Date.now())
        if (!activeSession) return false
        const result = changePassword.run(salt, hash, account.id, account.password_hash)
        if (!result.changes) return false
        revokeOtherSessions.run(account.id, account.token_hash)
        return true
      })
    },
    close() {
      db.close()
    },
  }
}
