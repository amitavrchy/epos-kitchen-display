import { config } from './config'

/** Linked Kitchen Display licence (F182): a Back Office device of type "Kitchen Display" bound to this screen. */
export interface KdsLink {
  deviceToken: string
  deviceId: string
  deviceName: string
  locationName?: string
  stations: string[]
}

export interface KdsPrefs {
  warnMin: number
  lateMin: number
  view: 'tickets' | 'summary'
}

const LINK_KEY = 'kds.link'
const PREFS_KEY = 'kds.prefs'

const read = <T>(k: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(k)
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback
  } catch {
    return fallback
  }
}

export const loadLink = () => read<KdsLink | null>(LINK_KEY, null)
export const saveLink = (l: KdsLink | null) => (l ? localStorage.setItem(LINK_KEY, JSON.stringify(l)) : localStorage.removeItem(LINK_KEY))
export const loadPrefs = () => read<KdsPrefs>(PREFS_KEY, { warnMin: 5, lateMin: 10, view: 'tickets' })
export const savePrefs = (p: KdsPrefs) => localStorage.setItem(PREFS_KEY, JSON.stringify(p))

export function fingerprint() {
  let fp = localStorage.getItem('kds.fingerprint')
  if (!fp) {
    fp = 'kds-' + crypto.randomUUID()
    localStorage.setItem('kds.fingerprint', fp)
  }
  return fp
}

export async function api<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const res = await fetch(config.apiUrl + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: 'Bearer ' + init.token } : {}) },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error((body as { message?: string } | null)?.message ?? res.statusText)
  return body as T
}

/** Station names come from the location's order channels (the same names the tills route tickets to). */
export async function refreshLink(link: KdsLink): Promise<KdsLink> {
  const b = await api<{ device: { name: string }; location: { name: string }; orderChannels: Array<{ name: string }> }>('/v1/sync/pull', { token: link.deviceToken })
  return { ...link, deviceName: b.device.name, locationName: b.location.name, stations: b.orderChannels.map((c) => c.name.toLowerCase()) }
}

