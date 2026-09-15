//how frames refer to each other: the roles of acts and claim-duties, their pre- and
//postconditions, and the reverse (where a fact is used). used by the visualization view.

//roles per relation frame type, in display order
export const roleDefinitions = {
  act: [
    { attribute: 'action', label: 'Action' },
    { attribute: 'actor', label: 'Actor' },
    { attribute: 'object', label: 'Object' },
    { attribute: 'recipient', label: 'Recipient' },
  ],
  claim_duty: [
    { attribute: 'duty', label: 'Duty' },
    { attribute: 'claimant', label: 'Claimant' },
    { attribute: 'holder', label: 'Duty holder' },
  ],
}

//a frame together with all frames in its subdivision (only facts have a subdivision)
export function framesIn(frame) {
  return [frame].concat(frame.subdivision ? frame.subdivision.allFrames : [])
}

//roles of an act or claim-duty, each with the frame assigned to it (or null)
export function rolesOf(frame) {
  return (roleDefinitions[frame.typeId] ?? []).map(({ attribute, label }) => ({
    attribute,
    label,
    frame: frame[attribute] ?? null,
  }))
}

//every way in which `relationFrame` uses another frame, as { frame, relation } pairs.
//subdivisions are included, so a fact that is part of a role's subdivision counts too.
export function usesOf(relationFrame) {
  const uses = []
  rolesOf(relationFrame).forEach(({ label, frame }) => {
    if (frame) framesIn(frame).forEach((f) => uses.push({ frame: f, relation: label }))
  })
  if (relationFrame.typeId == 'act') {
    relationFrame.precondition.allFrames.forEach((f) => uses.push({ frame: f, relation: 'Precondition' }))
    relationFrame.creates
      .flatMap(framesIn)
      .forEach((f) => uses.push({ frame: f, relation: 'Creates' }))
    relationFrame.terminates
      .flatMap(framesIn)
      .forEach((f) => uses.push({ frame: f, relation: 'Terminates' }))
  }
  return uses
}

//acts and claim-duties that use `frame`, each with the relations in which they use it
export function usagesOf(frame, allFrames) {
  return allFrames
    .filter((f) => f.id != frame.id && ['act', 'claim_duty'].includes(f.typeId))
    .map((relationFrame) => ({
      frame: relationFrame,
      relations: [
        ...new Set(
          usesOf(relationFrame)
            .filter((use) => use.frame.id == frame.id)
            .map((use) => use.relation),
        ),
      ],
    }))
    .filter((usage) => usage.relations.length > 0)
}
