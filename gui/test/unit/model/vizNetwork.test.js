import { describe, it, expect } from 'vitest'
import { Act } from '../../../src/model/act.js'
import { Fact } from '../../../src/model/fact.js'
import { Claimduty } from '../../../src/model/claimduty.js'
import { Network } from '../../../src/model/viz/network.js'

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

describe('viz Network', () => {
  it('creates a node per act and claim-duty, not for facts', () => {
    const cd = new Claimduty()
    cd.typeId = 'claim_duty'
    const network = new Network([fact('f'), act('a'), cd])
    expect(network.nodes.map((n) => n.frame.typeId)).toEqual(['act', 'claim_duty'])
  })

  // regression: frames have no allFrames property, which used to throw here
  it('links an act to the acts that need what it creates, with roles filled in', () => {
    const applicant = fact('applicant')
    const submitted = fact('submitted')
    const apply = act('apply')
    apply.actor = applicant
    apply.creates.push(submitted)
    const grant = act('grant')
    grant.recipient = applicant
    grant.precondition.frame = submitted
    grant.terminates.push(submitted)
    const cd = new Claimduty()
    cd.typeId = 'claim_duty'
    cd.claimant = applicant

    const network = new Network([applicant, submitted, apply, grant, cd])
    expect(network.links.map((l) => [l.source.frame.shortName, l.target.frame.shortName])).toEqual([
      ['apply', 'grant'],
    ])
  })
})
