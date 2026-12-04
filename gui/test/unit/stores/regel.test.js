import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const saveAs = vi.fn()
vi.mock('file-saver', () => ({ default: { saveAs: (...a) => saveAs(...a) } }))
vi.mock('../../../src/helpers/alertWidget.js', () => ({ alertWidget: vi.fn() }))
vi.mock('../../../src/services/ApiServices.js', () => ({
  convertToRDF: vi.fn().mockResolvedValue('<a> <b> <c> .'),
  convertRDFToJSON: vi.fn(),
  getTasksFromTriply: vi.fn(),
  getTaskFromTriply: vi.fn(),
  getSourceList: vi.fn(),
  getSourceFromTriply: vi.fn(),
  saveTask: vi.fn(),
}))

import { useRegelStore } from '../../../src/stores/regel.js'
import { Task } from '../../../src/model/task.js'

describe('regel store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    saveAs.mockClear()
  })

  it('saveInterpretationAsTrig downloads the converted RDF via file-saver', async () => {
    const store = useRegelStore()
    store.task = new Task()
    await store.saveInterpretationAsTrig()
    expect(saveAs).toHaveBeenCalledTimes(1)
    expect(saveAs.mock.calls[0][0]).toBeInstanceOf(Blob)
    expect(saveAs.mock.calls[0][1]).toMatch(/_interpretation\.trig$/)
  })
})
