import { describe, expect, it } from 'vitest'
import {
  DISMISSED_UPDATE_VERSION_KEY,
  deriveUpdateNoticeState,
  readDismissedUpdateVersion,
  writeDismissedUpdateVersion,
} from '../src/client/update-notice.tsx'

function memoryStorage (): Storage {
  const map = new Map<string, string>()
  return {
    get length () { return map.size },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => { map.delete(key) },
    setItem: (key: string, value: string) => { map.set(key, value) },
  }
}

describe('update-notice', () => {
  it('shows red dot, menu badge, and toast when a new version is available', () => {
    const state = deriveUpdateNoticeState({ phase: 'available', version: '2.0.30' }, undefined)
    expect(state).toEqual({
      hasUpdate: true,
      latestVersion: '2.0.30',
      phase: 'available',
      shouldShowToast: true,
    })
  })

  it('suppresses toast after dismissing the same version while keeping hasUpdate true', () => {
    const storage = memoryStorage()
    writeDismissedUpdateVersion('2.0.30', storage)
    expect(readDismissedUpdateVersion(storage)).toBe('2.0.30')
    expect(storage.getItem(DISMISSED_UPDATE_VERSION_KEY)).toBe('2.0.30')

    const sameVersion = deriveUpdateNoticeState(
      { phase: 'available', version: '2.0.30' },
      readDismissedUpdateVersion(storage),
    )
    expect(sameVersion.hasUpdate).toBe(true)
    expect(sameVersion.shouldShowToast).toBe(false)

    const newerVersion = deriveUpdateNoticeState(
      { phase: 'available', version: '2.0.31' },
      readDismissedUpdateVersion(storage),
    )
    expect(newerVersion.hasUpdate).toBe(true)
    expect(newerVersion.shouldShowToast).toBe(true)
  })

  it('hides update indicators when disabled or already current', () => {
    expect(deriveUpdateNoticeState({ phase: 'current', version: '2.0.30' }, undefined).hasUpdate).toBe(false)
    expect(deriveUpdateNoticeState({ phase: 'available', version: '2.0.30', disabled: true }, undefined).hasUpdate).toBe(false)
  })
})
