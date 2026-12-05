import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt, pct } from '../api'
import { Cabecera, COLORES, Kpi, useDatos } from '../comunes'
import type { Impacto, Modelo, Simulacion } from '../tipos'

const porcentaje = (v: number) => `${Math.round(v * 100)} %`

export default function ImpactoSocial() {
  const { datos: im, error } = useDatos<Impacto>('/impacto')
  const { datos: modelo } = useDatos<Modelo>('/modelo')
  const [edad, setEdad] = useState(60)
  const [dosis, setDosis] = useState(3)
  const [fabricante, setFabricante] = useState('PFIZER')
  const [sim, setSim] = useState<Simulacion | null>(null)
  const [errSim, setErrSim] = useState('')
  const [calculando, setCalculando] = useState(false)

  const simular = async (e: FormEvent) => {
    e.preventDefault()
    setErrSim('')
    setCalculando(true)
    try {
      setSim(await api<Simulacion>('/simular', { edad_minima: edad, dosis, fabricante }))
    } catch (err) {
      setErrSim((err as Error).message)
    } finally {
      setCalculando(false)
    }
  }

  const dosisNombre = (g: string) => (g === '3' ? '3 o más' : g === '0' ? 'Sin dosis' : `${g} dosis`)
  const departamentos = (im?.por_departamento ?? []).filter((d) => d.pacientes >= 100).slice(0, 12)

  return (
    <div className="pila">
      <Cabecera
        titulo="Impacto social"
        texto={
          <>
            <b>{im?.pregunta ?? '¿A qué pacientes conviene vigilar más de cerca desde el ingreso?'}</b> Las cifras se calculan con
            el modelo vigente sobre {fmt(im?.pacientes)} pacientes reales del MINSA que no se usaron para entrenar.
          </>
        }
      />
      {error && <div className="error">{error}</div>}

      <div className="grilla g4">
        <Kpi titulo="Hospitalizados evaluados" valor={fmt(im?.pacientes)} sub={`mortalidad real ${pct(im?.tasa_mortalidad)}`} />
        <Kpi titulo="Fallecimientos reales" valor={fmt(im?.fallecidos)} sub={`el modelo esperaba ${fmt(im?.fallecidos_esperados)}`} />
        <Kpi
          titulo="Detectados a tiempo"
          valor={im ? `${fmt(im.pct_detectados, 1)} %` : '—'}
          sub={`${fmt(im?.fallecidos_detectados)} fallecidos estaban entre los priorizados`}
        />
        <Kpi titulo="Pacientes priorizados" valor={fmt(im?.priorizados)} sub={`umbral ${fmt(im?.umbral, 2)} · precisión ${pct(im?.precision)}`} />
      </div>

      <div className="grilla g2">
        <div className="panel">
          <h2>Por grupo de edad</h2>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={im?.por_edad ?? []}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="grupo" />
                <YAxis tickFormatter={porcentaje} />
                <Tooltip formatter={(v) => pct(Number(v))} />
                <Legend />
                <Bar dataKey="tasa_real" name="Mortalidad real" fill={COLORES.marino} radius={[4, 4, 0, 0]} />
                <Bar dataKey="riesgo_medio" name="Riesgo estimado" fill={COLORES.verde} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <h2>Por dosis de vacuna previas al ingreso</h2>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={(im?.por_dosis ?? []).map((g) => ({ ...g, nombre: dosisNombre(g.grupo) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="nombre" />
                <YAxis tickFormatter={porcentaje} />
                <Tooltip formatter={(v) => pct(Number(v))} />
                <Legend />
                <Bar dataKey="tasa_real" name="Mortalidad real" fill={COLORES.marino} radius={[4, 4, 0, 0]} />
                <Bar dataKey="riesgo_medio" name="Riesgo estimado" fill={COLORES.verde} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <h2>A lo largo de la pandemia</h2>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={im?.por_periodo ?? []}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="grupo" />
                <YAxis tickFormatter={porcentaje} />
                <Tooltip formatter={(v) => pct(Number(v))} />
                <Legend />
                <Line dataKey="tasa_real" name="Mortalidad real" stroke={COLORES.marino} strokeWidth={2} />
                <Line dataKey="riesgo_medio" name="Riesgo estimado" stroke={COLORES.verde} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <h2>Departamentos con mayor mortalidad</h2>
          <table>
            <thead>
              <tr>
                <th>Departamento</th>
                <th className="num">Pacientes</th>
                <th className="num">Mortalidad</th>
                <th style={{ width: '35%' }}></th>
              </tr>
            </thead>
            <tbody>
              {departamentos.map((d) => (
                <tr key={d.grupo}>
                  <td>{d.grupo}</td>
                  <td className="num">{fmt(d.pacientes)}</td>
                  <td className="num">{pct(d.tasa_real)}</td>
                  <td>
                    <div className="barra">
                      <div style={{ width: `${Math.min(100, d.tasa_real * 150)}%`, background: COLORES.rojo }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="nota">
            Las diferencias entre regiones reflejan también su capacidad de atención (camas UCI, oxígeno). No deben usarse para
            asignar menos recursos a ninguna región.
          </p>
        </div>
      </div>

      <div className="panel pila">
        <h2>Simulador de escenarios de vacunación</h2>
        <p className="nota">
          ¿Cuántos fallecimientos esperaría el modelo si los pacientes desde cierta edad hubieran llegado con más dosis? El
          cálculo recodifica a esos pacientes y vuelve a predecir en paralelo.
        </p>
        <form className="fila" onSubmit={simular} style={{ alignItems: 'flex-end', gap: 16 }}>
          <label className="campo" style={{ minWidth: 220 }}>
            Desde los {edad} años
            <input type="range" min={0} max={90} step={5} value={edad} onChange={(e) => setEdad(Number(e.target.value))} />
          </label>
          <label className="campo">
            Con al menos
            <select value={dosis} onChange={(e) => setDosis(Number(e.target.value))}>
              <option value={1}>1 dosis</option>
              <option value={2}>2 dosis</option>
              <option value={3}>3 dosis</option>
            </select>
          </label>
          <label className="campo">
            Vacuna (si no tenía ninguna)
            <select value={fabricante} onChange={(e) => setFabricante(e.target.value)}>
              {(modelo?.categorias.fabricante ?? ['PFIZER']).filter((f) => f !== 'NINGUNA').map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <button className="boton" disabled={calculando}>
            {calculando ? 'Calculando…' : 'Simular escenario'}
          </button>
        </form>
        {errSim && <div className="error">{errSim}</div>}
        {sim && (
          <>
            <div className="grilla g4">
              <Kpi titulo="Pacientes que cambian" valor={fmt(sim.pacientes_afectados)} sub={`de ${fmt(sim.pacientes)}`} />
              <Kpi titulo="Fallecimientos esperados hoy" valor={fmt(sim.fallecidos_esperados_antes)} />
              <Kpi titulo="En el escenario" valor={fmt(sim.fallecidos_esperados_despues)} sub={`−${fmt(sim.reduccion_pct, 1)} %`} />
              <Kpi titulo="Fallecimientos evitables estimados" valor={fmt(sim.fallecimientos_evitables)} sub={`calculado en ${fmt(sim.ms, 1)} ms`} />
            </div>
            <div className="aviso">{sim.advertencia}</div>
          </>
        )}
      </div>
    </div>
  )
}
