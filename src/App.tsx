import { useCallback, useEffect, useMemo, useState } from 'react'
import './App.css'
import { config } from './config'
import { SettingsPanel } from './Settings'
import { loadLink, loadPrefs, refreshLink, saveLink, savePrefs, type KdsLink, type KdsPrefs } from './kdsStore'

type Status = 'new' | 'preparing' | 'ready' | 'bumped' | 'recalled' | 'cancelled'

interface OrderItem {
  id: string
  name: string
  quantity: number
  modifiers?: string[]
  note?: string
  station?: string
  done?: boolean
  voided?: boolean
}

interface KitchenOrder {
  id: string
  orderNumber?: string
  table?: string
  serviceType?: string
  staff?: string
  notes?: string
  items: OrderItem[]
  stations: string[]
  status: Status
  stationStatus: Record<string, Status>
  createdAt: string
  recalledAt?: string
  completedAt?: string
  changes: { at: string; type: string; detail?: string }[]
}

interface BridgeEvent {
  type: string
  data: { order?: KitchenOrder; orders?: KitchenOrder[]; diffs?: string[] }
}

interface SummaryRow {
  name: string
  modifiers: string[]
  quantity: number
  orders: number
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(config.deviceServiceUrl + path, { ...init, headers: { 'Content-Type': 'application/json' } })
  if (!res.ok) throw new Error(res.statusText)
  return (await res.json()) as T
}

function elapsed(o: KitchenOrder, now: number) {
  const start = Date.parse(o.recalledAt ?? o.createdAt)
  return Math.max(0, Math.floor((now - start) / 1000))
}

const fmt = (s: number) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')

export default function App() {
  const [station, setStation] = useState<string>(() => new URLSearchParams(location.search).get('station') ?? config.station)
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const [connected, setConnected] = useState(false)
  const [showCompleted, setShowCompleted] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const [link, setLinkState] = useState<KdsLink | null>(() => loadLink())
  const [prefs, setPrefsState] = useState<KdsPrefs>(() => loadPrefs())
  const [settings, setSettings] = useState(false)
  const [summary, setSummary] = useState<SummaryRow[]>([])
  const [moving, setMoving] = useState<string | null>(null)
  const setLink = (l: KdsLink | null) => {
    saveLink(l)
    setLinkState(l)
  }
  const setPrefs = (p: KdsPrefs) => {
    savePrefs(p)
    setPrefsState(p)
  }
  const WARN_SEC = prefs.warnMin * 60
  const LATE_SEC = prefs.lateMin * 60

  // Refresh the licence's station list (order channels) on start; keep working from the bridge if offline.
  useEffect(() => {
    const l = loadLink()
    if (!l) return
    refreshLink(l)
      .then((fresh) => {
        saveLink(fresh)
        setLinkState(fresh)
      })
      .catch(() => undefined)
  }, [])

  const load = useCallback(() => {
    const q = new URLSearchParams()
    if (station) q.set('station', station)
    if (showCompleted) q.set('includeCompleted', 'true')
    call<KitchenOrder[]>('/api/kitchen/orders?' + q.toString())
      .then((o) => {
        setOrders(o)
        setError('')
      })
      .catch((e: Error) => setError('Device bridge not reachable: ' + e.message))
    if (prefs.view === 'summary')
      call<SummaryRow[]>('/api/kitchen/summary' + (station ? '?station=' + encodeURIComponent(station) : ''))
        .then(setSummary)
        .catch(() => undefined)
  }, [station, showCompleted, prefs.view])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let ws: WebSocket | null = null
    let closed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const connect = () => {
      ws = new WebSocket(config.deviceWsUrl)
      ws.onopen = () => {
        setConnected(true)
        ws?.send(JSON.stringify({ type: 'subscribe', topics: ['kitchen'], station: station || undefined }))
        load()
      }
      ws.onmessage = (e) => {
        try {
          const evt = JSON.parse(String(e.data)) as BridgeEvent
          if (evt.type.startsWith('kitchen.')) load()
        } catch {
          /* ignore */
        }
      }
      ws.onclose = () => {
        setConnected(false)
        if (!closed) retry = setTimeout(connect, 2000)
      }
      ws.onerror = () => ws?.close()
    }
    connect()
    return () => {
      closed = true
      if (retry) clearTimeout(retry)
      ws?.close()
    }
  }, [station, load])

  const act = async (id: string, action: 'preparing' | 'ready' | 'bumped' | 'recall') => {
    try {
      if (action === 'recall') await call('/api/kitchen/orders/' + id + '/recall', { method: 'POST', body: JSON.stringify({ station: station || undefined }) })
      else await call('/api/kitchen/orders/' + id + '/status', { method: 'POST', body: JSON.stringify({ status: action, station: station || undefined }) })
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const moveTo = async (id: string, to: string) => {
    setMoving(null)
    try {
      await call('/api/kitchen/orders/' + id + '/move', { method: 'POST', body: JSON.stringify({ toStation: to, itemIds: station ? orders.find((o) => o.id === id)?.items.map((i) => i.id) : undefined }) })
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const toggleItem = async (orderId: string, item: OrderItem) => {
    await call('/api/kitchen/orders/' + orderId + '/items/' + item.id, { method: 'POST', body: JSON.stringify({ done: !item.done }) }).catch(() => undefined)
    load()
  }

  // Stations match order channel names (lower case). Any station can be opened with ?station=<name>.
  const stations = useMemo(() => {
    const base = ['', ...(link?.stations.length ? link.stations : ['kitchen', 'bar', 'grill'])]
    return station && !base.includes(station) ? [...base, station] : base
  }, [station, link])

  return (
    <div className="kds">
      <header>
        <strong>Kitchen Display{link ? ' · ' + link.deviceName : ''}</strong>
        <label>
          Station{' '}
          <select value={station} onChange={(e) => setStation(e.target.value)}>
            {stations.map((s) => (
              <option key={s} value={s}>{s || 'All stations'}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={showCompleted} onChange={(e) => setShowCompleted(e.target.checked)} /> Show completed (recall)
        </label>
        <div className="seg">
          <button className={prefs.view === 'tickets' ? 'on' : ''} onClick={() => setPrefs({ ...prefs, view: 'tickets' })}>
            Tickets
          </button>
          <button className={prefs.view === 'summary' ? 'on' : ''} onClick={() => setPrefs({ ...prefs, view: 'summary' })}>
            Summary
          </button>
        </div>
        <span className="spacer" />
        <button onClick={() => setSettings(true)}>Settings</button>
        <span className={connected ? 'conn ok' : 'conn'}>{connected ? 'Live' : 'Disconnected'}</span>
        <span>{orders.length} orders</span>
      </header>
      {error && <p className="error">{error}</p>}
      {prefs.view === 'summary' && (
        <section className="summary">
          <table>
            <thead>
              <tr>
                <th>Qty</th>
                <th>Item</th>
                <th>Tickets</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((r) => (
                <tr key={r.name + r.modifiers.join()}>
                  <td className="qty">{r.quantity}</td>
                  <td>
                    {r.name}
                    {r.modifiers.length > 0 && <div className="mod">+ {r.modifiers.join(', ')}</div>}
                  </td>
                  <td>{r.orders}</td>
                </tr>
              ))}
              {!summary.length && (
                <tr>
                  <td colSpan={3} className="empty">
                    Nothing waiting
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
      {settings && <SettingsPanel link={link} prefs={prefs} onLink={setLink} onPrefs={setPrefs} onClose={() => setSettings(false)} />}
      <main className={'board' + (prefs.view === 'summary' ? ' hidden' : '')}>
        {orders.map((o) => {
          const status = station ? (o.stationStatus[station] ?? o.status) : o.status
          const secs = elapsed(o, now)
          const age = secs >= LATE_SEC ? 'late' : secs >= WARN_SEC ? 'warn' : ''
          const changed = o.changes.some((c) => c.type === 'changed')
          return (
            <article key={o.id} className={'ticket status-' + status + ' ' + age}>
              <div className="ticket-head">
                <span>#{o.orderNumber ?? o.id.slice(0, 6)}</span>
                <span className="timer">{fmt(secs)}</span>
              </div>
              <div className="meta">
                {o.table && <span>Table {o.table}</span>}
                {o.serviceType && <span>{o.serviceType}</span>}
                {o.staff && <span>{o.staff}</span>}
                <span className="badge">{status}</span>
                {changed && status !== 'bumped' && <span className="badge changed">changed</span>}
              </div>
              <ul>
                {o.items.map((i) => (
                  <li key={i.id} className={(i.done ? 'done ' : '') + (i.voided ? 'voided' : '')} onClick={() => void toggleItem(o.id, i)}>
                    <b>{i.quantity} x</b> {i.name}
                    {i.modifiers?.map((m) => <div className="mod" key={m}>+ {m}</div>)}
                    {i.note && <div className="mod">* {i.note}</div>}
                  </li>
                ))}
              </ul>
              {o.notes && <p className="note">{o.notes}</p>}
              <div className="actions">
                {status === 'bumped' || status === 'ready' ? (
                  <button onClick={() => void act(o.id, 'recall')}>Recall</button>
                ) : (
                  <>
                    {status !== 'preparing' && <button onClick={() => void act(o.id, 'preparing')}>Start</button>}
                    <button onClick={() => void act(o.id, 'ready')}>Ready</button>
                    <button className="bump" onClick={() => void act(o.id, 'bumped')}>Bump</button>
                    <button onClick={() => setMoving(moving === o.id ? null : o.id)}>Move</button>
                  </>
                )}
              </div>
              {moving === o.id && (
                <div className="move-to">
                  Move {station ? 'these items' : 'ticket'} to:
                  {stations
                    .filter((s) => s && s !== station)
                    .map((s) => (
                      <button key={s} onClick={() => void moveTo(o.id, s)}>
                        {s}
                      </button>
                    ))}
                </div>
              )}
            </article>
          )
        })}
        {orders.length === 0 && !error && <p className="empty">No open orders</p>}
      </main>
    </div>
  )
}
