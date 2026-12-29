// `getRandomValues` rather than `randomUUID`, which a page served over plain HTTP does not have.
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const hex = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

let id = uuid()

export const operationId = () => id

/** Starts a new user action, or with `earlier` goes back to one that is being finished. */
export const newOperation = (earlier?: string) => void (id = earlier ?? uuid())

/** Sends what `start` requests before its first await under a new id, leaving the current one in place. */
export function outsideOperation<T>(start: () => T): T {
  const current = id
  id = uuid()
  try {
    return start()
  } finally {
    id = current
  }
}

export const operationHeaders = (): Record<string, string> => ({ 'X-Operation-Id': id })

function onInput(e: Event) {
  if (e.type !== 'keydown' || (e as KeyboardEvent).key === 'Enter') newOperation()
}

/** Gives each click, submit, change, Enter and history step its own operation id. */
export function watchUserActions(): void {
  for (const type of ['click', 'submit', 'change', 'keydown', 'popstate'])
    window.addEventListener(type, onInput, { capture: true })
}
