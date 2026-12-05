import { useState, type FormEvent } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt } from '../api'
import { Cabecera, Cifras, EJES, Estrella, SERIE, useDatos } from '../comunes'
import { useTiempoReal } from '../tiempoReal'
import type { Entrenamiento as Resultado } from '../tipos'

export default function Entrenamiento() {
  const { entrenamiento: vivo, conexion, metricas } = useTiempoReal()
  const [epocas, setEpocas] = useState(500)
  const [tasa, setTasa] = useState(1)
  const [nodos, setNodos] = useState(3)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [ultimo, setUltimo] = useState<Resultado | null>(null)
  const historial = useDatos<Resultado[]>('/entrenamientos?limite=8', ultimo?.version)

  const entrenar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      setUltimo(await api<Resultado>('/entrenar', { epocas, tasa, nodos }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  const curva = (vivo?.perdidas ?? []).map((p, i) => ({ epoca: i + 1, perdida: p }))
  const avance = vivo ? Math.round((100 * vivo.epoca) / Math.max(1, vivo.epocas)) : 0
  const fin = vivo?.fin ?? ultimo
  const enCurso = !!vivo?.activo || enviando
  const nodosVista = vivo?.nodos?.length ? vivo.nodos : metricas?.nodos ?? []

  return (
    <div className="pila">
      <Cabecera
        ceja="04 · Administración"
        titulo="Entrenar el modelo en el clúster"
        texto="En cada época la API envía los pesos a los nodos por TCP; cada nodo calcula con 4 goroutines el gradiente de su parte del millón de filas y la API los suma en orden fijo. El avance llega por WebSocket."
      />
      <div className="grilla g-4-8">
        <div className="pila">
          <form className="panel pila" onSubmit={entrenar} style={{ gap: 14 }}>
            <h2>Parámetros</h2>
            <label className="campo">
              Épocas (1 a 2000)
              <input type="number" min={1} max={2000} value={epocas} onChange={(e) => setEpocas(Number(e.target.value))} />
            </label>
            <label className="campo">
              Tasa de aprendizaje
              <input type="number" step={0.1} min={0.1} max={10} value={tasa} onChange={(e) => setTasa(Number(e.target.value))} />
            </label>
            <div className="campo">
              Nodos que participan
              <div className="segmentos">
                {[1, 2, 3].map((n) => (
                  <button type="button" key={n} className={nodos === n ? 'sel' : ''} onClick={() => setNodos(n)}>
                    {n} {n === 1 ? 'nodo' : 'nodos'}
                  </button>
                ))}
              </div>
            </div>
            <button className="boton" disabled={enCurso}>
              {enCurso ? 'Entrenando…' : 'Iniciar el entrenamiento'}
            </button>
            {conexion !== 'conectado' && <p className="nota">Sin conexión en vivo: verás solo el resultado final.</p>}
            {error && <div className="error">{error}</div>}
          </form>
          <p className="nota" style={{ padding: '0 4px' }}>
            Si un nodo cae a mitad del entrenamiento (<span className="mono">docker compose stop nodo2</span>), su parte pasa al
            siguiente nodo vivo en la misma época y el entrenamiento termina igual.
          </p>
        </div>

        <section className="panel pila" style={{ gap: 12 }}>
          <div className="fila entre">
            <h2>Curva de pérdida</h2>
            {vivo && (
              <span className={`etiqueta ${vivo.activo ? 'alerta viva' : vivo.error ? 'critico' : 'bien'}`}>
                {vivo.activo ? `época ${fmt(vivo.epoca)} de ${fmt(vivo.epocas)}` : vivo.error ? 'falló' : 'terminado'}
              </span>
            )}
          </div>
          <div className="progreso" aria-label={`Avance ${avance} %`}>
            <div style={{ width: `${avance}%` }} />
          </div>
          <div style={{ height: 300 }}>
            <ResponsiveContainer>
              <LineChart data={curva} margin={{ right: 16 }}>
                <CartesianGrid stroke={EJES.rejilla} vertical={false} />
                <XAxis dataKey="epoca" type="number" domain={[1, vivo?.epocas ?? 'auto']} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
                <YAxis domain={['auto', 'auto']} tickFormatter={(v) => Number(v).toFixed(3)} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} axisLine={false} width={56} />
                <Tooltip itemStyle={{ color: '#17202a' }} formatter={(v) => Number(v).toFixed(6)} labelFormatter={(l) => `Época ${l}`} />
                <Line dataKey="perdida" name="Pérdida (entropía cruzada)" stroke={SERIE.a} dot={false} strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {!vivo && <p className="nota">Inicia un entrenamiento para ver la curva en vivo.</p>}
          <div className="panel-cab" style={{ margin: '8px 0 0' }}>
            <h3>Topología en estrella</h3>
            {vivo?.activo ? <span className="etiqueta bien viva">pesos y gradientes en tránsito</span> : <p>la API coordina; los nodos solo hablan con ella</p>}
          </div>
          <div style={{ maxWidth: 620, width: '100%', margin: '0 auto' }}>
            <Estrella nodos={nodosVista} activo={!!vivo?.activo} />
          </div>
          {vivo?.error && <div className="error">{vivo.error}</div>}
          {fin && (
            <Cifras
              items={[
                { t: `Modelo v${fin.version}`, v: <>AUC {fmt(fin.auc, 4)}</>, s: `F1 ${fmt(fin.f1, 3)} con el mejor umbral` },
                { t: 'Tiempo total', v: <>{fmt(fin.ms / 1000, 2)}<small>s</small></>, s: `${fmt(fin.ms_por_epoca, 2)} ms por época` },
                { t: 'Pérdida final', v: fmt(fin.perdida_final, 5), s: `${fmt(fin.filas)} filas · ${fin.nodos_usados} nodos` },
                { t: 'Reasignaciones', v: fmt(fin.reasignaciones), s: 'partes recalculadas por otro nodo' },
              ]}
            />
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-cab">
          <h2>Historial de entrenamientos</h2>
          <p>guardado en MongoDB</p>
        </div>
        {historial.error && <div className="error">{historial.error}</div>}
        <table>
          <thead>
            <tr>
              <th>Versión</th>
              <th>Fecha</th>
              <th>Usuario</th>
              <th className="num">Épocas</th>
              <th className="num">Nodos</th>
              <th className="num">Tiempo</th>
              <th className="num">Reasign.</th>
              <th className="num">Pérdida</th>
              <th className="num">AUC</th>
            </tr>
          </thead>
          <tbody>
            {(historial.datos ?? []).map((h) => (
              <tr key={h.version + h.fecha}>
                <td><b>v{h.version}</b></td>
                <td>{new Date(h.fecha).toLocaleString('es-PE')}</td>
                <td>{h.usuario}</td>
                <td className="num">{fmt(h.epocas)}</td>
                <td className="num">{h.nodos_usados}</td>
                <td className="num">{fmt(h.ms / 1000, 2)} s</td>
                <td className="num">{fmt(h.reasignaciones)}</td>
                <td className="num">{fmt(h.perdida_final, 6)}</td>
                <td className="num">{fmt(h.auc, 4)}</td>
              </tr>
            ))}
            {historial.datos?.length === 0 && (
              <tr>
                <td colSpan={9} className="nota">Aún no hay entrenamientos registrados.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  )
}
