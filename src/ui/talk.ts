import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function openTalk() {
  if (open) return
  open = true
  emit()
}
export function closeTalk() {
  if (!open) return
  open = false
  emit()
}
export function useTalkOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
}
