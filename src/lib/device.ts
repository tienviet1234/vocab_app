/**
 * A random id this browser gives itself (nothing about the device or the child): lets the
 * teacher see that two children handed in from one phone, or one child from two.
 */
const KEY = 'vocab:device'
let memory: string | null = null

function make(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
export function deviceId(): string {
  if (memory) return memory
  try {
    memory = localStorage.getItem(KEY)
    if (!memory || !/^[A-Za-z0-9-]{8,64}$/.test(memory)) {
      memory = make()
      localStorage.setItem(KEY, memory)
    }
  } catch {
    // Storage blocked (private mode): an id for this page only.
    memory ??= make()
  }
  return memory
}
