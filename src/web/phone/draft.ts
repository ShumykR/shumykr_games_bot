/** The unfinished work of this device, so that a reload or a look into a chat loses nothing. */
import type { Task, Value } from '../../phone/types'
import { read, write } from '../storage'

const KEY = 'phone.draft'
const mark = (code: string, task: Task) => JSON.stringify([code, task.step, task.chain, task.prompt])

export function saveDraft(code: string, task: Task, value: Value): void {
  write(KEY, JSON.stringify({ mark: mark(code, task), value }))
}

export function savedDraft(code: string, task: Task): Value | null {
  try {
    const saved = JSON.parse(read(KEY) ?? 'null') as { mark: string; value: Value } | null
    return saved?.mark === mark(code, task) ? saved.value : null
  } catch {
    return null
  }
}

export const dropDraft = () => write(KEY, null)
