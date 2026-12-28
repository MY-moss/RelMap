import { describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { checkDatabaseIntegrity, closeDb, getDb, getDrizzleDb, isDbEncrypted } from '../../src/main/db/connection'
import { MIGRATIONS, runMigrations } from '../../src/main/db/migrations'
import { createPerson, deletePerson, getPersonById, listPersons, updatePerson } from '../../src/main/db/repositories/person.repo'

// tests/setup gives Electron a disposable userData directory. This suite uses
// the actual cipher-capable native driver, schema and contact repository.
describe('contacts against a freshly migrated local database', () => {
  it('migrates twice, persists edits across reopen, and deletes the fixture', () => {
    try {
      const db = getDb()
      runMigrations(db)
      runMigrations(db)
      expect(db.pragma('user_version', { simple: true })).toBe(Math.max(...MIGRATIONS.map(m => m.version)))
      expect(getDrizzleDb().get(sql`SELECT 1 AS ready`)).toEqual({ ready: 1 })
      const result = createPerson({ name: 'Fixture contact', company: 'Fixture lab' })
      expect(result.success).toBe(true)
      if (!result.success) throw Error(result.error)
      const id = result.data.id
      const edited = updatePerson(id, { nickname: 'Test alias' })
      if (!edited.success) throw Error(edited.error)
      expect(edited.data.nickname).toBe('Test alias')
      closeDb()
      const read = getPersonById(id)
      if (!read.success) throw Error(read.error)
      expect(read.data.nickname).toBe('Test alias')
      const listed = listPersons()
      if (!listed.success) throw Error(listed.error)
      expect(listed.data.map(item => item.id)).toContain(id)
      expect(deletePerson(id).success).toBe(true)
      expect(getPersonById(id).success).toBe(false)
    } finally {
      closeDb()
    }
  })
})

it('checks healthy database handles and never caches an uninitialized error as success', () => {
  closeDb()
  expect(checkDatabaseIntegrity().ok).toBe(false)
  expect(checkDatabaseIntegrity().ok).toBe(false)
  try {
    runMigrations(getDb())
    expect(checkDatabaseIntegrity()).toEqual({ ok: true, message: 'ok' })
    expect(isDbEncrypted()).toBe(false)
    closeDb()
    expect(checkDatabaseIntegrity().ok).toBe(false)
    getDb()
    expect(checkDatabaseIntegrity()).toEqual({ ok: true, message: 'ok' })
  } finally {
    closeDb()
  }
})
