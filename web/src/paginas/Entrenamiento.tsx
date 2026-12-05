import { useState, type FormEvent } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt } from '../api'
import { Cabecera, COLORES, Kpi, useDatos } from '../comunes'
import { useTiempoReal } from '../tiempoReal'
import type { Entrenamiento as Resultado } from '../tipos'

export default function Entrenamiento() {
  const { entrenamiento: vivo, conexion } = useTiempoReal()
  const [epocas, setEpocas] = useState(500)
  const [tasa, setTasa] = useState(1)
  const [nodos, setNodos] = useState(3)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [ultimo, setUltimo] = useState<Resultado | null>(null)
  const historial = useDatos<Resultado[]>('/entrenamientos?limite=10', ultimo?.version)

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
  const enCurso = vivo?.activo || enviando

  return (
    <div className="pila">
      <Cabecera
        titulo="Entrenamiento distribuido"
        texto="La API reparte cada época entre los nodos por TCP: cada nodo calcula el gradiente de su rango de filas con 4 goroutines y la API los suma en orden fijo. La curva llega en tiempo real por WebSocket."
      />
      <div className="grilla g3">
        <form className="panel pila" onSubmit={entrenar}>
          <h2>Parámetros</h2>
          <label className="campo">
            Épocas (1 a 2000)
            <input type="number" min={1} max={2000} value={epocas} onChange={(e) => setEpocas(Number(e.target.value))} />
          </label>
          <label className="campo">
            Tasa de aprendizaje
            <input type="number" step={0.1} min={0.1} max={10} value={tasa} onChange={(e) => setTasa(Number(e.target.value))} />
          </label>
          <div className="fila">
            <span className="nota">Nodos a usar</span>
            <div className="segmentos">
              {[1, 2, 3].map((n) => (
                <button type="button" key={n} className={nodos === n ? 'sel' : ''} onClick={() => setNodos(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <button className="boton" disabled={enCurso}>
            {enCurso ? 'Entrenando…' : 'Iniciar entrenamiento'}
          </button>
          {conexion !== 'conectado' && <p className="nota">Sin WebSocket: se verá solo el resultado final.</p>}
          {error && <div className="error">{error}</div>}
          <p className="nota">
            Si se detiene un nodo durante el entrenamiento (docker compose stop nodo2), su rango se reasigna al siguiente nodo vivo
            en la misma época.
          </p>
        </form>

        <div className="panel col2 pila">
          <div className="fila" style={{ justifyContent: 'space-between' }}>
            <h2>Curva de pérdida</h2>
            {vivo && (
              <span className={`pildora ${vivo.activo ? 'medio' : vivo.error ? 'mal' : 'ok'}`}>
                {vivo.activo ? `época ${vivo.epoca} de ${vivo.epocas}` : vivo.error ? 'error' : 'terminado'}
              </span>
            )}
          </div>
          <div className="barra">
            <div style={{ width: `${avance}%` }} />
          </div>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={curva}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="epoca" type="number" domain={[1, vivo?.epocas ?? 'auto']} />
                <YAxis domain={['auto', 'auto']} tickFormatter={(v) => Number(v).toFixed(3)} width={60} />
                <Tooltip formatter={(v) => Number(v).toFixed(6)} labelFormatter={(l) => `Época ${l}`} />
                <Line dataKey="perdida" name="Pérdida" stroke={COLORES.verde} dot={false} strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {vivo?.error && <div className="error">{vivo.error}</div>}
          <div className="grilla g3">
            {(vivo?.nodos ?? []).map((n) => (
              <div className="kpi" key={n.dir}>
                <div className="fila" style={{ justifyContent: 'space-between' }}>
                  <b>{n.nodo || n.dir}</b>
                  <span className={`pildora ${n.activo ? 'ok' : 'mal'}`}>{n.activo ? 'activo' : 'caído'}</span>
                </div>
                <div className="s">{n.dir}</div>
                <div className="s">
                  {fmt(n.peticiones)} gradientes · {fmt(n.ms_calculo / Math.max(1, n.peticiones), 1)} ms promedio
                </div>
                {n.fallos > 0 && <div className="s" style={{ color: 'var(--rojo)' }}>{n.ultimo_error}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {fin && (
        <div className="grilla g4">
          <Kpi titulo={`Modelo v${fin.version}`} valor={`AUC ${fmt(fin.auc, 4)}`} sub={`F1 ${fmt(fin.f1, 3)} con el mejor umbral`} />
          <Kpi titulo="Tiempo total" valor={`${fmt(fin.ms / 1000, 2)} s`} sub={`${fmt(fin.ms_por_epoca, 2)} ms por época`} />
          <Kpi titulo="Pérdida final" valor={fmt(fin.perdida_final, 6)} sub={`${fmt(fin.filas)} filas · ${fin.nodos_usados} nodos`} />
          <Kpi titulo="Reasignaciones" valor={fmt(fin.reasignaciones)} sub="rangos recalculados por otro nodo" />
        </div>
      )}

      <div className="panel">
        <h2>Historial de entrenamientos</h2>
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
                <td>v{h.version}</td>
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
                <td colSpan={9} className="nota">
                  Aún no hay entrenamientos registrados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
