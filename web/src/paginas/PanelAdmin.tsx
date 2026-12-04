import { useEffect, useRef, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt } from '../api'
import { Cabecera, Cifras, EJES, Estrella, SERIE } from '../comunes'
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
        ceja="05 · Administración"
        titulo="Clúster y métricas en vivo"
        texto="Estado de los nodos ML, rendimiento de la API y actividad, actualizado cada 2 segundos por WebSocket."
        extra={
          <span className={`etiqueta ${conexion === 'conectado' ? 'bien viva' : 'critico'}`}>
            {conexion === 'conectado' ? `${fmt(mensajes)} mensajes recibidos` : 'sin conexión en vivo'}
          </span>
        }
      />
      <Cifras
        items={[
          { t: 'Nodos activos', v: m ? <>{m.nodos_activos}<small>/ {m.nodos.length}</small></> : '—', s: m?.entrenando ? 'entrenamiento en curso' : 'en espera' },
          { t: '/predecir · p50 · p95 · p99', v: lat?.p95_ms !== undefined ? <>{fmt(lat.p95_ms, 2)}<small>ms</small></> : '—', s: lat?.muestras ? `${fmt(lat.p50_ms, 2)} · ${fmt(lat.p95_ms, 2)} · ${fmt(lat.p99_ms, 2)} ms · ${fmt(lat.bajo_100ms_pct, 1)} % bajo 100 ms` : 'sin consultas aún' },
          { t: 'Consultas por segundo', v: fmt(m?.predicciones_por_seg, 1), s: `${fmt(m?.predicciones)} en total · ${fmt(aciertos, 1)} % desde caché` },
          { t: 'API coordinadora', v: cpu(m?.api.cpu_pct), s: `${fmt(m?.api.mem_mb)} MB · ${fmt(m?.api.goroutines)} goroutines · ${fmt(m?.clientes_ws)} en vivo` },
        ]}
      />

      <div className="grilla g-5-7">
        <section className="panel">
          <div className="panel-cab">
            <h2>Topología</h2>
            <p>TCP · un JSON por línea</p>
          </div>
          <Estrella nodos={m?.nodos ?? []} activo={!!m?.entrenando} />
        </section>
        <section className="panel">
          <div className="panel-cab">
            <h2>Nodos ML</h2>
            <p>CPU: 100 % = un núcleo</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>Nodo</th>
                <th>Dirección</th>
                <th>Estado</th>
                <th className="num">CPU</th>
                <th className="num">Memoria</th>
                <th className="num">Goroutines</th>
                <th className="num">Latencia</th>
              </tr>
            </thead>
            <tbody>
              {(m?.nodos ?? []).map((n) => (
                <tr key={n.dir}>
                  <td><b>{n.nodo || '—'}</b></td>
                  <td className="mono" style={{ fontSize: '0.88rem' }}>{n.dir}</td>
                  <td>
                    <span className={`etiqueta ${n.activo ? 'bien' : 'critico'}`}>{n.activo ? 'activo' : 'sin respuesta'}</span>
                  </td>
                  <td className="num">{cpu(n.uso?.cpu_pct)}</td>
                  <td className="num">{n.uso ? `${fmt(n.uso.mem_mb)} MB` : '—'}</td>
                  <td className="num">{fmt(n.uso?.goroutines)}</td>
                  <td className="num">{n.activo ? `${fmt(n.ms_calculo, 2)} ms` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!m && <p className="nota" style={{ marginTop: 10 }}>Esperando la primera actualización…</p>}
          <p className="nota" style={{ marginTop: 10 }}>Cada nodo carga el conjunto completo de {fmt(m?.nodos[0]?.filas)} filas para poder cubrir la parte de un nodo caído.</p>
        </section>
      </div>

      <div className="grilla g-5-7">
        <section className="panel">
          <div className="panel-cab">
            <h2>Bases de datos</h2>
            <p>MongoDB persiste · Redis guarda caché</p>
          </div>
          <table>
            <tbody>
              {Object.entries(bd?.mongodb ?? {}).map(([k, v]) => (
                <tr key={k}>
                  <td><span className="etiqueta neutra">MongoDB</span> {k}</td>
                  <td className="num">{fmt(v)}</td>
                </tr>
              ))}
              {Object.entries(bd?.redis ?? {}).map(([k, v]) => (
                <tr key={k}>
                  <td><span className="etiqueta neutra">Redis</span> {k.replace(/_/g, ' ')}</td>
                  <td className="num">{typeof v === 'number' ? fmt(v) : String(v)}</td>
                </tr>
              ))}
              {!bd?.mongodb && !bd?.redis && (
                <tr>
                  <td className="nota">MongoDB y Redis no están conectados: la API funciona en memoria.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <div className="panel-cab">
            <h2>Latencia de /predecir en vivo</h2>
            <p>últimos 2 minutos</p>
          </div>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={historial} margin={{ right: 12 }}>
                <CartesianGrid stroke={EJES.rejilla} vertical={false} />
                <XAxis dataKey="hora" minTickGap={48} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
                <YAxis unit=" ms" width={64} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} axisLine={false} />
                <Tooltip itemStyle={{ color: '#17202a' }} />
                <Legend iconType="circle" />
                <Line dataKey="p50" name="p50" stroke={SERIE.a} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="p95" name="p95" stroke={SERIE.b} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="p99" name="p99" stroke={SERIE.c} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="panel pila" style={{ gap: 12 }}>
        <div className="fila entre">
          <h2>Registro de la API en vivo</h2>
          <input aria-label="Filtrar el registro" placeholder="Filtrar: entrenar, nodo2, 403…" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ width: 280 }} />
        </div>
        <div className="consola" ref={consola}>
          {lineas.map((l, i) => {
            const hora = l.slice(0, 19)
            const resto = l.slice(19)
            return (
              <div key={i} className={/ 4\d\d | 5\d\d |error|AVISO/i.test(l) ? 'e' : ''}>
                <span className="t">{hora}</span>
                {resto}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
