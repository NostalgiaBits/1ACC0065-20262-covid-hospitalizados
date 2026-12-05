import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt, nombreVariable } from '../api'
import { Cabecera, EJES, ESTADO, EscalaRiesgo, nivel, useDatos } from '../comunes'
import type { Modelo, Paciente, Prediccion } from '../tipos'

const INICIAL: Paciente = { edad: 68, sexo: 'M', dosis_previas: 0, fabricante: 'NINGUNA', departamento: 'LIMA', periodo: '2021-S1' }
const NIVEL = { alto: 'Riesgo alto', medio: 'Riesgo medio', bajo: 'Riesgo bajo' }

export default function SimularPaciente() {
  const { datos: modelo, error: errModelo } = useDatos<Modelo>('/modelo')
  const [p, setP] = useState<Paciente>(INICIAL)
  const [res, setRes] = useState<Prediccion | null>(null)
  const [vacunado, setVacunado] = useState<Prediccion | null>(null)
  const [error, setError] = useState('')
  const [calculando, setCalculando] = useState(false)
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
    setCalculando(true)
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
    } finally {
      setCalculando(false)
    }
  }

  const factores = (res?.factores ?? []).map((f) => ({ ...f, nombre: nombreVariable(f.variable) }))

  return (
    <div className="pila">
      <Cabecera
        ceja="02 · Evaluación al ingreso"
        titulo="Evaluar a un paciente"
        texto="Solo se usan datos que se conocen al admitirlo. La API responde con su probabilidad estimada, el nivel de prioridad y los factores que más pesan."
      />
      <div className="grilla g-4-8">
        <form className="panel pila" onSubmit={predecir} style={{ gap: 16 }}>
          <h2>Datos de admisión</h2>
          <label className="campo">
            <span className="fila entre">
              Edad <b style={{ color: 'var(--tinta)', fontSize: '1rem' }}>{p.edad} años</b>
            </span>
            <input type="range" min={cat?.edad[0] ?? 0} max={cat?.edad[1] ?? 100} value={p.edad} onChange={(e) => cambiar('edad', Number(e.target.value))} />
          </label>
          <div className="campo">
            Sexo
            <div className="segmentos">
              {(cat?.sexo ?? ['F', 'M']).map((s) => (
                <button type="button" key={s} className={p.sexo === s ? 'sel' : ''} onClick={() => cambiar('sexo', s)}>
                  {s === 'M' ? 'Masculino' : 'Femenino'}
                </button>
              ))}
            </div>
          </div>
          <div className="campo">
            Dosis de vacuna antes del ingreso
            <div className="segmentos">
              {[0, 1, 2, 3].map((d) => (
                <button type="button" key={d} className={p.dosis_previas === d ? 'sel' : ''} onClick={() => cambiar('dosis_previas', d)}>
                  {d === 0 ? 'Ninguna' : d === 3 ? '3 o más' : d}
                </button>
              ))}
            </div>
          </div>
          <label className="campo">
            Vacuna de la primera dosis
            <select value={p.fabricante} disabled={p.dosis_previas === 0} onChange={(e) => cambiar('fabricante', e.target.value)}>
              {(cat?.fabricante ?? ['NINGUNA']).map((f) => (
                <option key={f} value={f} disabled={p.dosis_previas > 0 && f === 'NINGUNA'}>
                  {f === 'NINGUNA' ? 'Ninguna' : f.charAt(0) + f.slice(1).toLowerCase()}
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
          <button className="boton" disabled={calculando}>
            {calculando ? 'Calculando…' : 'Calcular el riesgo'}
          </button>
          {(error || errModelo) && <div className="error">{error || errModelo}</div>}
        </form>

        <section className="panel pila" style={{ gap: 14 }} aria-live="polite">
          {!res && (
            <div className="pila" style={{ gap: 10, padding: '24px 0' }}>
              <h2>El resultado aparecerá aquí</h2>
              <p className="nota">Ajusta los datos de admisión y pulsa «Calcular el riesgo». Cada consulta se responde en milisegundos.</p>
              <EscalaRiesgo p={0} umbral={modelo?.metricas_mejor_f1.umbral ?? 0.28} />
            </div>
          )}
          {res && (
            <>
              <div className="fila entre" style={{ alignItems: 'flex-end' }}>
                <div>
                  <div className="nota">Probabilidad estimada de fallecer</div>
                  <div className="prob">{fmt(res.probabilidad * 100, 1)}<span style={{ fontSize: '1.4rem', color: 'var(--tinta-2)' }}> %</span></div>
                </div>
                <div className="fila">
                  <span className={`etiqueta ${nivel(res.riesgo)}`}>{NIVEL[res.riesgo]}</span>
                  <span className={`etiqueta ${res.prioritario ? 'critico' : 'bien'}`}>{res.prioritario ? 'Vigilancia reforzada' : 'Vigilancia estándar'}</span>
                </div>
              </div>
              <EscalaRiesgo p={res.probabilidad} umbral={res.umbral} comparar={vacunado?.probabilidad} />
              {vacunado && (
                <p className="nota">
                  Con 3 dosis previas, el mismo paciente tendría <b style={{ color: 'var(--bien-texto)' }}>{vacunado.porcentaje}</b> de riesgo:{' '}
                  {fmt((res.probabilidad - vacunado.probabilidad) * 100, 1)} puntos menos.
                </p>
              )}
              <div className="panel-cab" style={{ margin: '6px 0 0' }}>
                <h3>Qué empuja el resultado</h3>
                <p>odds ratio: mayor que 1 sube el riesgo, menor que 1 lo baja</p>
              </div>
              <div style={{ height: 40 + factores.length * 42 }}>
                <ResponsiveContainer>
                  <BarChart data={factores} layout="vertical" margin={{ left: 8, right: 48 }} barCategoryGap={8}>
                    <CartesianGrid stroke={EJES.rejilla} horizontal={false} />
                    <XAxis type="number" domain={[0, 'auto']} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
                    <YAxis type="category" dataKey="nombre" width={170} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
                    <Tooltip itemStyle={{ color: '#17202a' }} formatter={(v) => fmt(Number(v), 2)} cursor={{ fill: '#eaf0ee' }} />
                    <ReferenceLine x={1} stroke="#17202a" />
                    <Bar dataKey="odds_ratio" name="Odds ratio" radius={[0, 4, 4, 0]}>
                      {factores.map((f) => (
                        <Cell key={f.variable} fill={f.odds_ratio >= 1 ? ESTADO.critico : ESTADO.bien} />
                      ))}
                      <LabelList dataKey="odds_ratio" position="right" formatter={(v) => `×${fmt(Number(v), 2)}`} style={{ fontSize: 13, fill: '#17202a' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="fila entre nota">
                <span>
                  Respuesta en <b style={{ color: 'var(--tinta)' }}>{fmt(res.latencia_ms, 3)} ms</b> · {res.cache === 'hit' ? 'desde la caché de Redis' : 'calculado por el modelo'} · modelo v{res.modelo_version}
                </span>
                <span>umbral de prioridad {fmt(res.umbral * 100, 0)} %</span>
              </div>
              <div className="aviso">{res.aviso}</div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
