import { describe, expect, it, vi } from 'vitest'
const { rows } = vi.hoisted(() => ({ rows: vi.fn() }))
vi.mock('../../src/main/db/connection', () => ({ getDb: () => ({ prepare: () => ({ all: rows }) }) }))
import { getLouvainCommunities } from '../../src/main/ai/smart_grouping'

function edge(a: string, b: string, weight = 80) {
  return { person_id: a, related_person_id: b, intimacy: weight }
}
function groups() {
  const result = getLouvainCommunities()
  if (!result.success) throw Error(result.error)
  return result.data!.map(community => community.memberIds.slice().sort()).sort()
}
describe('public community lookup with synthetic relationship rows', () => {
  it('returns nothing for an empty graph', () => {
    rows.mockReturnValue([])
    expect(groups()).toEqual([])
  })
  it('hides communities below the three-person display threshold', () => {
    rows.mockReturnValue([edge('a','b')])
    expect(groups()).toEqual([])
  })
  it('handles zero-weight graphs', () => {
    rows.mockReturnValue([edge('a','b',0), edge('b','c',0)])
    expect(groups()).toEqual([])
  })
  it('returns both disconnected triangles exactly once without splitting them', () => {
    const triangle = (a: string,b: string,c: string) => [edge(a,b),edge(b,c),edge(c,a)]
    rows.mockReturnValue([...triangle('a','b','c'), ...triangle('d','e','f')])
    expect(groups()).toEqual([['a','b','c'], ['d','e','f']])
  })
  it('returns a failed result on a database error', () => {
    rows.mockImplementationOnce(() => { throw Error('synthetic read error') })
    expect(getLouvainCommunities()).toEqual({ success: false, error: 'synthetic read error' })
  })
})
