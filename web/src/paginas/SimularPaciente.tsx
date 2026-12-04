import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt, nombreVariable } from '../api'
import { Cabecera, colorRiesgo, COLORES, useDatos } from '../comunes'
import type { Modelo, Paciente, Prediccion } from '../tipos'

const INICIAL: Paciente = { edad: 68, sexo: 'M', dosis_previas: 0, fabricante: 'NINGUNA', departamento: 'LIMA', periodo: '2021-S1' }

function Medidor({ p }: { p: Prediccion }) {
  const c = colorRiesgo(p.riesgo)
  const grados = Math.round(p.probabilidad * 360)
  return (
    <div className="medidor" style={{ background: `conic-gradient(${c} ${grados}deg, #edf1f5 ${grados}deg)` }}>
      <div>
        <span>
          <b>{p.porcentaje}</b>
          <span className={`pildora ${p.riesgo === 'alto' ? 'mal' : p.riesgo === 'medio' ? 'medio' : 'ok'}`}>riesgo {p.riesgo}</span>
        </span>
      </div>
    </div>
  )
}

export default function SimularPaciente() {
  const { datos: modelo, error: errModelo } = useDatos<Modelo>('/modelo')
  const [p, setP] = useState<Paciente>(INICIAL)
  const [res, setRes] = useState<Prediccion | null>(null)
  const [vacunado, setVacunado] = useState<Prediccion | null>(null)
  const [error, setError] = useState('')
  const cat = modelo?.categorias

  const cambiar = <K extends keyof Paciente>(k: K, v: Paciente[K]) => {
    const n = { ...p, [k]: v }
    if (k === 'dosis_previas' && v === 0) n.fabricante = 'NINGUNA'
    if (k === 'dosis_previas' && Number(v) > 0 && n.fabricante === 'NINGUNA') n.fabricante = 'PFIZER'
    setP(n)
  }

  const predecir = async (e?: FormEvent) => {
    e?.preventDefault()
    setError('')
    try {
      const r = await api<Prediccion>('/predecir', p)
      setRes(r)
      setVacunado(
        p.dosis_previas < 3
          ? await api<Prediccion>('/predecir', { ...p, dosis_previas: 3, fabricante: p.fabricante === 'NINGUNA' ? 'PFIZER' : p.fabricante })
          : null,
      )
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const factores = (res?.factores ?? []).map((f) => ({ ...f, nombre: nombreVariable(f.variable) }))

  return (
    <div className="pila">
      <Cabecera
        titulo="Simular un paciente"
        texto="Ingresa los datos que se conocen al momento del ingreso. La API responde con la probabilidad estimada, el nivel de riesgo y los factores que más pesan."
      />
      <div className="grilla g3">
        <form className="panel pila" onSubmit={predecir}>
          <h2>Datos del paciente</h2>
          <label className="campo">
            Edad: <b style={{ color: 'var(--marino)' }}>{p.edad} años</b>
            <input type="range" min={cat?.edad[0] ?? 0} max={cat?.edad[1] ?? 100} value={p.edad} onChange={(e) => cambiar('edad', Number(e.target.value))} />
          </label>
          <div className="fila">
            <span className="nota">Sexo</span>
            <div className="segmentos">
              {(cat?.sexo ?? ['F', 'M']).map((s) => (
                <button type="button" key={s} className={p.sexo === s ? 'sel' : ''} onClick={() => cambiar('sexo', s)}>
                  {s === 'M' ? 'Masculino' : 'Femenino'}
                </button>
              ))}
            </div>
          </div>
          <div className="fila">
            <span className="nota">Dosis previas al ingreso</span>
            <div className="segmentos">
              {[0, 1, 2, 3].map((d) => (
                <button type="button" key={d} className={p.dosis_previas === d ? 'sel' : ''} onClick={() => cambiar('dosis_previas', d)}>
                  {d === 3 ? '3+' : d}
                </button>
              ))}
            </div>
          </div>
          <label className="campo">
            Vacuna de la primera dosis
            <select value={p.fabricante} disabled={p.dosis_previas === 0} onChange={(e) => cambiar('fabricante', e.target.value)}>
              {(cat?.fabricante ?? ['NINGUNA']).map((f) => (
                <option key={f} value={f} disabled={p.dosis_previas > 0 && f === 'NINGUNA'}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            Departamento
            <select value={p.departamento} onChange={(e) => cambiar('departamento', e.target.value)}>
              {(cat?.departamento ?? ['LIMA']).slice().sort().map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            Periodo de ingreso
            <select value={p.periodo} onChange={(e) => cambiar('periodo', e.target.value)}>
              {(cat?.periodo ?? ['2021-S1']).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <button className="boton">Calcular riesgo</button>
          {(error || errModelo) && <div className="error">{error || errModelo}</div>}
        </form>

        <div className="panel col2 pila">
          <h2>Resultado</h2>
          {!res && <p className="nota">Completa los datos y pulsa «Calcular riesgo».</p>}
          {res && (
            <>
              <div className="resultado">
                <Medidor p={res} />
                <div className="pila" style={{ gap: 10 }}>
                  <div className="fila">
                    <span className={`pildora ${res.prioritario ? 'mal' : 'ok'}`}>
                      {res.prioritario ? 'Prioritario: vigilancia reforzada' : 'Vigilancia estándar'}
                    </span>
                    <span className="pildora gris">umbral {fmt(res.umbral, 2)}</span>
                    <span className="pildora gris">modelo v{res.modelo_version}</span>
                  </div>
                  <div className="fila nota">
                    Respuesta de la API en <b>{fmt(res.latencia_ms, 3)} ms</b> · caché Redis:{' '}
                    <b>{res.cache === 'hit' ? 'acierto' : 'cálculo nuevo'}</b>
                  </div>
                  {vacunado && (
                    <div className="panel" style={{ padding: '10px 14px', boxShadow: 'none' }}>
                      Con <b>3 dosis previas</b>, el mismo paciente tendría <b>{vacunado.porcentaje}</b> de riesgo (
                      {fmt((res.probabilidad - vacunado.probabilidad) * 100, 1)} puntos menos).
                    </div>
                  )}
                </div>
              </div>
              <h3>Factores que más influyen (odds ratio: mayor que 1 aumenta el riesgo)</h3>
              <div style={{ height: 200 }}>
                <ResponsiveContainer>
                  <BarChart data={factores} layout="vertical" margin={{ left: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" domain={[0, 'auto']} />
                    <YAxis type="category" dataKey="nombre" width={170} />
                    <Tooltip formatter={(v) => fmt(Number(v), 2)} />
                    <ReferenceLine x={1} stroke={COLORES.gris} strokeDasharray="4 4" />
                    <Bar dataKey="odds_ratio" name="Odds ratio" radius={[0, 4, 4, 0]}>
                      {factores.map((f) => (
                        <Cell key={f.variable} fill={f.odds_ratio >= 1 ? COLORES.rojo : COLORES.verde} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="aviso">{res.aviso}</div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
