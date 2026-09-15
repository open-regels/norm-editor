import { describe, it, expect } from 'vitest'
import { Act } from '../../../src/model/act.js'
import { Fact } from '../../../src/model/fact.js'
import { Claimduty } from '../../../src/model/claimduty.js'
import { framesIn, rolesOf, usesOf, usagesOf } from '../../../src/helpers/frameRelations.js'

function fact(label) {
  const f = new Fact(label)
  f.typeId = 'fact'
  return f
}

function act(label) {
  const a = new Act()
  a.typeId = 'act'
  a.shortName = label
  return a
}

describe('frameRelations', () => {
  it('framesIn includes the frames of a subdivision', () => {
    const whole = fact('whole')
    const part = fact('part')
    whole.subdivision.frame = part
    expect(framesIn(whole).map((f) => f.shortName)).toEqual(['whole', 'part'])
  })

  it('rolesOf lists every role of an act, set or not', () => {
    const applicant = fact('applicant')
    const apply = act('apply')
    apply.actor = applicant
    expect(rolesOf(apply).map((r) => [r.label, r.frame?.shortName ?? null])).toEqual([
      ['Action', null],
      ['Actor', 'applicant'],
      ['Object', null],
      ['Recipient', null],
    ])
  })

  it('rolesOf lists the roles of a claim-duty and nothing for a fact', () => {
    const cd = new Claimduty()
    cd.typeId = 'claim_duty'
    expect(rolesOf(cd).map((r) => r.attribute)).toEqual(['duty', 'claimant', 'holder'])
    expect(rolesOf(fact('x'))).toEqual([])
  })

  it('usesOf covers roles, precondition and postcondition', () => {
    const applicant = fact('applicant')
    const resident = fact('resident')
    const submitted = fact('submitted')
    const apply = act('apply')
    apply.actor = applicant
    apply.precondition.frame = resident
    apply.creates.push(submitted)
    expect(usesOf(apply).map((u) => [u.frame.shortName, u.relation])).toEqual([
      ['applicant', 'Actor'],
      ['resident', 'Precondition'],
      ['submitted', 'Creates'],
    ])
  })

  it('usagesOf finds the acts that use a fact, with each relation once', () => {
    const submitted = fact('submitted')
    const apply = act('apply')
    apply.creates.push(submitted)
    const grant = act('grant')
    grant.precondition.frame = submitted
    grant.terminates.push(submitted)
    const unrelated = act('unrelated')

    const usages = usagesOf(submitted, [submitted, apply, grant, unrelated])
    expect(usages.map((u) => [u.frame.shortName, u.relations])).toEqual([
      ['apply', ['Creates']],
      ['grant', ['Precondition', 'Terminates']],
    ])
  })
})
