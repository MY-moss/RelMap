import { afterAll, beforeAll, expect, it } from 'vitest'
import { closeDb, getDb } from '../../src/main/db/connection'
import { runMigrations } from '../../src/main/db/migrations'
import { createPerson, deletePerson, getMainPerson, listPersons, setPersonMainIdentity, togglePersonFavorite } from '../../src/main/db/repositories/person.repo'
import { addGroupMembers, createGroup, listGroupMembers, listPersonGroups } from '../../src/main/db/repositories/groups.repo'
import { applyTag, createTag, listTagsByTarget, listTargetsByTag, updateTag } from '../../src/main/db/repositories/tags.repo'
import type { Result } from '../../src/shared/types'

function ok<T>(value: Result<T>): T {
  if (!value.success) throw Error(value.error)
  return value.data
}
beforeAll(() => runMigrations(getDb()))
afterAll(() => closeDb())

it('rolls back partially valid membership batches and cascades contact deletion', () => {
  const person = ok(createPerson({ name: 'Group fixture' }))
  const group = ok(createGroup({ name: 'Local group' }))
  expect(addGroupMembers(group.id, [person.id, 'missing-person']).success).toBe(false)
  expect(ok(listGroupMembers(group.id))).toHaveLength(0)
  ok(addGroupMembers(group.id, [person.id, person.id]))
  expect(ok(listGroupMembers(group.id)).map(p => p.id)).toEqual([person.id])
  expect(ok(listPersonGroups(person.id)).map(g => g.id)).toEqual([group.id])
  ok(deletePerson(person.id))
  expect(ok(listGroupMembers(group.id))).toEqual([])
})

it('transfers primary identity without duplicates and filters favorites', () => {
  const a = ok(createPerson({ name: 'Primary A' }))
  const b = ok(createPerson({ name: 'Primary B' }))
  ok(setPersonMainIdentity(a.id))
  ok(setPersonMainIdentity(b.id))
  expect(setPersonMainIdentity('absent').success).toBe(false)
  expect(ok(getMainPerson())?.id).toBe(b.id)
  expect(ok(listPersons()).filter(p => p.is_main_identity).map(p => p.id)).toEqual([b.id])
  ok(togglePersonFavorite(a.id))
  expect(ok(listPersons({ is_favorite: true })).map(p => p.id)).toEqual([a.id])
})

it('rejects tag-parent cycles, de-duplicates assignments and cleans only deleted contacts', () => {
  const parent = ok(createTag({ name: 'Parent fixture' }))
  const child = ok(createTag({ name: 'Child fixture', parent_id: parent.id }))
  expect(updateTag(parent.id, { parent_id: child.id }).success).toBe(false)
  const a = ok(createPerson({ name: 'Tagged A' }))
  const b = ok(createPerson({ name: 'Tagged B' }))
  ok(applyTag(child.id, a.id, 'person'))
  ok(applyTag(child.id, a.id, 'person'))
  ok(applyTag(child.id, b.id, 'person'))
  expect(ok(listTagsByTarget(a.id, 'person')).map(t => t.id)).toEqual([child.id])
  ok(deletePerson(a.id))
  expect(ok(listTargetsByTag(child.id))).toEqual([{ target_id: b.id, target_type: 'person' }])
})
