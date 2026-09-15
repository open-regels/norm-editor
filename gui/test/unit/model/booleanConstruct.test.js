import { describe, it, expect } from 'vitest'
import { BooleanConstruct } from '../../../src/model/booleanConstruct.js'

// Minimal stand-in for a real Frame (Fact/Act/ClaimDuty). BooleanConstruct only
// touches a frame's `id`, `label`, and `subdivision.allFrames`.
function makeFrame(id, label = `frame-${id}`) {
  return { id, label, subdivision: { allFrames: [] } }
}

// an atomic construct wrapping a single frame
function atom(frame) {
  const bc = new BooleanConstruct()
  bc.frame = frame
  return bc
}

describe('BooleanConstruct', () => {
  it('starts empty with a unique id', () => {
    const a = new BooleanConstruct()
    const b = new BooleanConstruct()
    expect(a.id).toBeTruthy()
    expect(a.id).not.toBe(b.id)
    expect(a.frame).toBeNull()
    expect(a.children).toEqual([])
    expect(a.isNegated).toBe(false)
    expect(a.operatorToJoinChildren).toBeNull()
    expect(a.parent).toBeNull()
  })

  it('isEmpty is true until a frame is added on some level', () => {
    const root = new BooleanConstruct()
    expect(root.isEmpty).toBe(true)
    const child = root.addEmptyChild()
    expect(root.isEmpty).toBe(true)
    child.addEmptyChild().frame = makeFrame('f')
    expect(root.isEmpty).toBe(false)
    expect(atom(makeFrame('g')).isEmpty).toBe(false)
  })

  it('reports depth via level, counting from a root of 0', () => {
    const root = new BooleanConstruct()
    const child = root.addEmptyChild()
    const grandchild = child.addEmptyChild()
    expect(root.level).toBe(0)
    expect(child.level).toBe(1)
    expect(grandchild.level).toBe(2)
  })

  it('addChild links parent and child both ways', () => {
    const parent = new BooleanConstruct()
    const child = new BooleanConstruct()
    parent.addChild(child)
    expect(parent.children).toContain(child)
    expect(child.parent).toBe(parent)
  })

  it('addEmptyChild appends and returns the new child', () => {
    const parent = new BooleanConstruct()
    const child = parent.addEmptyChild()
    expect(parent.children).toEqual([child])
    expect(child.parent).toBe(parent)
  })

  it('removeChild removes only the given child', () => {
    const parent = new BooleanConstruct()
    const a = parent.addEmptyChild()
    const b = parent.addEmptyChild()
    parent.removeChild(a)
    expect(parent.children).toEqual([b])
    // removing something that is not a child is a no-op
    parent.removeChild(new BooleanConstruct())
    expect(parent.children).toEqual([b])
  })

  it('allFrames collects frames across all levels', () => {
    const root = new BooleanConstruct()
    root.operatorToJoinChildren = 'and'
    const f1 = makeFrame(1)
    const f2 = makeFrame(2)
    root.addChild(atom(f1))
    root.addChild(atom(f2))
    expect(root.allFrames).toEqual([f1, f2])
  })

  it('allFrames includes frames nested inside a frame subdivision', () => {
    const nested = makeFrame(2)
    const parentFrame = makeFrame(1)
    parentFrame.subdivision = { allFrames: [nested] }
    expect(atom(parentFrame).allFrames).toEqual([parentFrame, nested])
  })

  it('subdivide pushes the current content down into a child and joins with "and"', () => {
    const frame = makeFrame(1)
    const bc = atom(frame)
    bc.subdivide()
    expect(bc.frame).toBeNull()
    expect(bc.operatorToJoinChildren).toBe('and')
    expect(bc.children).toHaveLength(1)
    expect(bc.children[0].frame).toBe(frame)
  })

  it('addParent inserts a new construct between a node and its parent', () => {
    const grandparent = new BooleanConstruct()
    const node = grandparent.addEmptyChild()
    node.addParent()
    const newParent = grandparent.children[0]
    expect(newParent).not.toBe(node)
    expect(newParent.parent).toBe(grandparent)
    expect(newParent.children).toEqual([node])
    expect(node.parent).toBe(newParent)
  })

  it('delete detaches a node from its parent', () => {
    const parent = new BooleanConstruct()
    const a = parent.addEmptyChild()
    const b = parent.addEmptyChild()
    a.delete()
    expect(parent.children).toEqual([b])
  })

  it('removeFrame clears a matching atomic frame and prunes it from its parent', () => {
    const root = new BooleanConstruct()
    root.operatorToJoinChildren = 'and'
    const f1 = makeFrame(1)
    const f2 = makeFrame(2)
    root.addChild(atom(f1))
    root.addChild(atom(f2))

    root.removeFrame(f1)

    // the atom holding f1 is pruned, leaving only f2's atom
    expect(root.children).toHaveLength(1)
    expect(root.children[0].frame).toBe(f2)
    // a single remaining child means the join operator is dropped
    expect(root.operatorToJoinChildren).toBeNull()
  })

  it('round-trips through toFlatObject / fromFlatObject, rebinding frames by id', () => {
    const root = new BooleanConstruct()
    root.operatorToJoinChildren = 'or'
    const f1 = makeFrame(1)
    const f2 = makeFrame(2)
    const child1 = atom(f1)
    child1.isNegated = true
    root.addChild(child1)
    root.addChild(atom(f2))

    const flat = root.toFlatObject()
    expect(flat).toEqual({
      frame: undefined,
      isNegated: false,
      operatorToJoinChildren: 'or',
      children: [
        { frame: 1, isNegated: true, operatorToJoinChildren: null, children: [] },
        { frame: 2, isNegated: false, operatorToJoinChildren: null, children: [] },
      ],
    })

    const rebuilt = new BooleanConstruct()
    rebuilt.fromFlatObject(flat, [f1, f2])
    expect(rebuilt.operatorToJoinChildren).toBe('or')
    expect(rebuilt.children.map((c) => c.frame)).toEqual([f1, f2])
    expect(rebuilt.children[0].isNegated).toBe(true)
    expect(rebuilt.children[0].parent).toBe(rebuilt)
  })

  it('toFlatObject drops empty children (no frame and no children)', () => {
    const root = new BooleanConstruct()
    root.addChild(atom(makeFrame(1)))
    root.addEmptyChild() // empty, should be filtered out
    expect(root.toFlatObject().children).toHaveLength(1)
  })

  it('toString renders an atomic construct as its frame label', () => {
    expect(atom(makeFrame(1, 'is adult')).toString()).toBe('is adult')
  })
})
