export async function fetchHubJson<T> (url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const rawText = await res.text()
  let parsed: { result?: T; error?: { detail?: string } } | undefined
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText) as { result?: T; error?: { detail?: string } }
    } catch {
      throw new Error(`HTTP ${res.status}: ${rawText.trim().slice(0, 120) || res.statusText}`)
    }
  }
  if (!res.ok) {
    throw new Error(parsed?.error?.detail ?? `HTTP ${res.status}: ${rawText.trim().slice(0, 120) || res.statusText}`)
  }
  if (parsed?.result === undefined) {
    throw new Error('Empty response from host')
  }
  return parsed.result
}
