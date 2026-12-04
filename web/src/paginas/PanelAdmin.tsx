import { useEffect, useRef, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt } from '../api'
import { Cabecera, COLORES, Kpi } from '../comunes'
import { useTiempoReal } from '../tiempoReal'

interface MetricasHTTP {
  mongodb?: Record<string, number>
  redis?: Record<string, unknown>
}

const cpu = (v?: number) => (v === undefined || v < 0 ? 'n/d' : `${fmt(v, 1)} %`)

export default function PanelAdmin() {
  const { metricas: m, historial, logs, conexion, mensajes } = useTiempoReal()
  const [bd, setBd] = useState<MetricasHTTP | null>(null)
  const [previos, setPrevios] = useState<string[]>([])
  const [filtro, setFiltro] = useState('')
  const consola = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api<string[]>('/logs?limite=150').then(setPrevios).catch(() => setPrevios([]))
    const cargar = () => api<MetricasHTTP>('/metricas').then(setBd).catch(() => {})
    cargar()
    const t = setInterval(cargar, 5000)
    return () => clearInterval(t)
  }, [])

  const lineas = [...previos, ...logs].filter((l) => !filtro || l.toLowerCase().includes(filtro.toLowerCase())).slice(-300)
  useEffect(() => {
    consola.current?.scrollTo({ top: consola.current.scrollHeight })
  }, [lineas.length])

  const lat = m?.latencia_predecir
  const aciertos = m && m.predicciones > 0 ? (100 * m.cache_hits) / m.predicciones : 0

  return (
    <div className="pila">
      <Cabecera
        titulo="Panel del clúster"
        texto="Estado de los nodos ML, latencia de la API y actividad, actualizado cada 2 segundos por WebSocket."
        extra={
          <span className={`pildora ${conexion === 'conectado' ? 'ok' : 'mal'}`}>
            {conexion === 'conectado' ? `${fmt(mensajes)} mensajes recibidos` : 'sin conexión en vivo'}
          </span>
        }
      />
      <div className="grilla g4">
        <Kpi titulo="Nodos activos" valor={m ? `${m.nodos_activos} / ${m.nodos.length}` : '—'} sub={m?.entrenando ? 'entrenamiento en curso' : 'en espera'} />
        <Kpi
          titulo="Latencia de /predecir (p50 · p95 · p99)"
          valor={lat?.p95_ms !== undefined ? `${fmt(lat.p95_ms, 2)} ms` : '—'}
          sub={lat?.muestras ? `${fmt(lat.p50_ms, 2)} · ${fmt(lat.p95_ms, 2)} · ${fmt(lat.p99_ms, 2)} ms · ${fmt(lat.bajo_100ms_pct, 1)} % bajo 100 ms` : 'sin muestras aún'}
        />
        <Kpi titulo="Predicciones por segundo" valor={fmt(m?.predicciones_por_seg, 1)} sub={`${fmt(m?.predicciones)} en total · ${fmt(aciertos, 1)} % desde caché`} />
        <Kpi titulo="API coordinadora" valor={cpu(m?.api.cpu_pct)} sub={`${fmt(m?.api.mem_mb)} MB · ${fmt(m?.api.goroutines)} goroutines · ${fmt(m?.clientes_ws)} clientes WS`} />
      </div>

      <div className="panel">
        <h2>Nodos ML</h2>
        <table>
          <thead>
            <tr>
              <th>Nodo</th>
              <th>Dirección TCP</th>
              <th>Estado</th>
              <th className="num">Filas</th>
              <th className="num">CPU (100 % = 1 núcleo)</th>
              <th className="num">Memoria</th>
              <th className="num">Goroutines</th>
              <th className="num">Latencia de salud</th>
            </tr>
          </thead>
          <tbody>
            {(m?.nodos ?? []).map((n) => (
              <tr key={n.dir}>
                <td><b>{n.nodo || '—'}</b></td>
                <td>{n.dir}</td>
                <td>
                  <span className={`pildora ${n.activo ? 'ok' : 'mal'}`}>{n.activo ? 'activo' : 'sin respuesta'}</span>
                </td>
                <td className="num">{fmt(n.filas)}</td>
                <td className="num">{cpu(n.uso?.cpu_pct)}</td>
                <td className="num">{n.uso ? `${fmt(n.uso.mem_mb)} MB` : '—'}</td>
                <td className="num">{fmt(n.uso?.goroutines)}</td>
                <td className="num">{n.activo ? `${fmt(n.ms_calculo, 2)} ms` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!m && <p className="nota">Esperando la primera actualización del WebSocket…</p>}
      </div>

      <div className="grilla g2">
        <div className="panel">
          <h2>Latencia de /predecir en vivo</h2>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={historial}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="hora" minTickGap={40} />
                <YAxis unit=" ms" width={60} />
                <Tooltip />
                <Legend />
                <Line dataKey="p50" stroke={COLORES.verde} dot={false} isAnimationActive={false} />
                <Line dataKey="p95" stroke={COLORES.ambar} dot={false} isAnimationActive={false} />
                <Line dataKey="p99" stroke={COLORES.rojo} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <h2>Bases de datos</h2>
          <table>
            <tbody>
              {Object.entries(bd?.mongodb ?? {}).map(([k, v]) => (
                <tr key={k}>
                  <td>MongoDB · {k}</td>
                  <td className="num">{fmt(v)}</td>
                </tr>
              ))}
              {Object.entries(bd?.redis ?? {}).map(([k, v]) => (
                <tr key={k}>
                  <td>Redis · {k}</td>
                  <td className="num">{typeof v === 'number' ? fmt(v) : String(v)}</td>
                </tr>
              ))}
              {!bd?.mongodb && !bd?.redis && (
                <tr>
                  <td className="nota">MongoDB y Redis no están conectados (la API funciona en memoria).</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel pila">
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <h2>Logs de la API en vivo</h2>
          <input placeholder="Filtrar (p. ej. entrenar, nodo2, 403)" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ width: 280 }} />
        </div>
        <div className="consola" ref={consola}>
          {lineas.map((l, i) => (
            <div key={i} className={/ 4\d\d | 5\d\d |error|AVISO/i.test(l) ? 'e' : ''}>
              {l}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
