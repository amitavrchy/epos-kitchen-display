import { useState } from 'react'
import { api, fingerprint, refreshLink, type KdsLink, type KdsPrefs } from './kdsStore'

export function SettingsPanel({ link, prefs, onLink, onPrefs, onClose }: { link: KdsLink | null; prefs: KdsPrefs; onLink: (l: KdsLink | null) => void; onPrefs: (p: KdsPrefs) => void; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [code,setCode]=useState('')
  const [password, setPassword] = useState('')
  const [userToken, setUserToken] = useState('')
  const [devices, setDevices] = useState<Array<{ id: string; name: string; deviceType: string; licenceStatus?: string }>>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const login = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const s = await api<{ accessToken: string }>('/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password,code }) })
      setUserToken(s.accessToken)
      const list = await api<Array<{ id: string; name: string; deviceType: string; isEnabled?: boolean }>>('/v1/Device', { token: s.accessToken })
      setDevices(list.filter((d) => d.deviceType === 'kitchen_display' && d.isEnabled !== false))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const activate = async (id: string) => {
    setBusy(true)
    setError('')
    try {
      const r = await api<{ deviceToken: string; device: { id: string; name: string } }>('/v1/auth/devices/' + id + '/activate', { method: 'POST', body: JSON.stringify({ fingerprint: fingerprint() }), token: userToken })
      onLink(await refreshLink({ deviceToken: r.deviceToken, deviceId: r.device.id, deviceName: r.device.name, stations: [] }))
      setUserToken('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="panel" role="dialog" aria-label="Settings">
        <header>
          <h2>Settings</h2>
          <button onClick={onClose}>Close</button>
        </header>
        <h3>Timers</h3>
        <div className="row">
          <label>
            Orange after (min){' '}
            <input type="number" min={1} value={prefs.warnMin} onChange={(e) => onPrefs({ ...prefs, warnMin: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
          <label>
            Red after (min){' '}
            <input type="number" min={1} value={prefs.lateMin} onChange={(e) => onPrefs({ ...prefs, lateMin: Math.max(prefs.warnMin + 1, Number(e.target.value) || 1) })} />
          </label>
        </div>
        <h3>Kitchen Display licence</h3>
        {error && <p className="error">{error}</p>}
        {link ? (
          <>
            <p>
              Linked as <b>{link.deviceName}</b>
              {link.locationName ? ' at ' + link.locationName : ''}. Stations: {link.stations.join(', ') || 'none'}.
            </p>
            <div className="row">
              <button onClick={() => void refreshLink(link).then(onLink, (e: Error) => setError(e.message))}>Refresh stations</button>
              <button className="danger" onClick={() => confirm('Unlink this screen from its Kitchen Display licence?') && onLink(null)}>
                Unlink
              </button>
            </div>
          </>
        ) : !userToken ? (
          <form onSubmit={(e) => void login(e)} className="stack">
            <p className="muted">Optional: sign in with the Back Office account to use a Kitchen Display licence. Stations then come from the location's order channels.</p>
            <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input placeholder="Authenticator code (if enabled)" inputMode="numeric" value={code} onChange={e=>setCode(e.target.value)}/>
            <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button disabled={busy}>Sign in</button>
          </form>
        ) : (
          <div className="stack">
            {devices.map((d) => (
              <button key={d.id} disabled={busy} onClick={() => void activate(d.id)}>
                {d.name}
              </button>
            ))}
            {!devices.length && <p className="muted">No Kitchen Display devices. Add a device of type Kitchen Display in Back Office › Devices.</p>}
          </div>
        )}
      </section>
    </div>
  )
}
