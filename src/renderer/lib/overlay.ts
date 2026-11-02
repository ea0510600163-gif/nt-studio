import { useEffect, useSyncExternalStore } from 'react'

let held = 0
const listeners = new Set<() => void>()

const emit = () => { for (const l of listeners) l() }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function useOverlayHold(active = true): void {
  useEffect(() => {
    if (!active) return
    held++
    emit()
    return () => {
      held--
      emit()
    }
  }, [active])
}

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, () => held > 0)
}
