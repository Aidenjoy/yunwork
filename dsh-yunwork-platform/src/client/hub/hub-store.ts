import { useSyncExternalStore } from 'react'

export interface HubViewState {
  readonly open: boolean
}

export interface HubViewStore {
  getSnapshot(): HubViewState
  subscribe(listener: () => void): () => void
  open(): void
  close(): void
}

export function createHubViewStore (): HubViewStore {
  let state: HubViewState = { open: false }
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    open: () => {
      if (state.open) return
      state = { open: true }
      emit()
    },
    close: () => {
      if (!state.open) return
      state = { open: false }
      emit()
    },
  }
}

export function useHubStore (store: HubViewStore): HubViewState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
