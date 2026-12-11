import { useId, useLayoutEffect, useSyncExternalStore } from "react"

/*
  The open Dialog and AlertDialog layers, in the order they opened. A dialog opened from another
  dialog shows alone: the one below is hidden (and its backdrop with it) until the top one closes.
  Only these two components take part, so a popover, select or date picker that opens inside a
  dialog, and the toasts, are never affected.
*/
let layers: readonly string[] = []
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function pushLayer(id: string) {
  if (layers.includes(id)) return
  layers = [...layers, id]
  emit()
}

export function removeLayer(id: string) {
  if (!layers.includes(id)) return
  layers = layers.filter((entry) => entry !== id)
  emit()
}

/** True for every layer but the top one. */
export function isCovered(id: string) {
  return layers.length > 0 && layers[layers.length - 1] !== id
}

export function resetLayers() {
  layers = []
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Call from a component that exists only while its dialog is open; true while another dialog is on top. */
export function useDialogLayer() {
  const id = useId()
  useLayoutEffect(() => {
    pushLayer(id)
    return () => removeLayer(id)
  }, [id])
  return useSyncExternalStore(
    subscribe,
    () => isCovered(id),
    () => false
  )
}

/** Classes for a covered layer's content and backdrop: out of sight, out of reach, no exit flash. */
export const COVERED = "data-[covered=true]:invisible data-[covered=true]:pointer-events-none"
