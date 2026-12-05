import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmt, pct } from '../api'
import { Cabecera, CienPersonas, Cifras, EJES, SERIE, useDatos } from '../comunes'
import type { Grupo, Impacto, Modelo, Simulacion } from '../tipos'

const porcentaje = (v: number) => `${Math.round(v * 100)} %`

function Comparacion({ titulo, datos, linea }: { titulo: string; datos: (Grupo & { nombre?: string })[]; linea?: boolean }) {
  return (
    <section className="panel">
      <div className="panel-cab">
        <h2>{titulo}</h2>
      </div>
      <div style={{ height: 250 }}>
        <ResponsiveContainer>
          {linea ? (
            <LineChart data={datos} margin={{ right: 12 }}>
              <CartesianGrid stroke={EJES.rejilla} vertical={false} />
              <XAxis dataKey="nombre" stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
              <YAxis tickFormatter={porcentaje} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip itemStyle={{ color: '#17202a' }} formatter={(v) => pct(Number(v))} />
              <Legend iconType="circle" />
              <Line dataKey="tasa_real" name="Mortalidad real" stroke={SERIE.a} strokeWidth={2} dot={{ r: 4 }} />
              <Line dataKey="riesgo_medio" name="Riesgo estimado" stroke={SERIE.b} strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          ) : (
            <BarChart data={datos} barGap={2} barCategoryGap="28%">
              <CartesianGrid stroke={EJES.rejilla} vertical={false} />
              <XAxis dataKey="nombre" stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
              <YAxis tickFormatter={porcentaje} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip itemStyle={{ color: '#17202a' }} formatter={(v) => pct(Number(v))} cursor={{ fill: '#eaf0ee' }} />
              <Legend iconType="circle" />
              <Bar dataKey="tasa_real" name="Mortalidad real" fill={SERIE.a} radius={[4, 4, 0, 0]} />
              <Bar dataKey="riesgo_medio" name="Riesgo estimado" fill={SERIE.b} radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  )
}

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

  const nombreDosis = (g: string) => (g === '3' ? '3 o más' : g === '0' ? 'Ninguna' : `${g} dosis`)
  const departamentos = (im?.por_departamento ?? []).filter((d) => d.pacientes >= 100).slice(0, 10)
  const maxTasa = Math.max(0.01, ...departamentos.map((d) => d.tasa_real))

  return (
    <div className="pila">
      <Cabecera
        ceja="03 · Impacto social"
        titulo="Lo que habría cambiado en los hospitales"
        texto={
          <>
            {im?.pregunta ?? '¿A qué pacientes conviene vigilar más de cerca desde el ingreso?'} La respuesta se mide con el modelo vigente
            sobre {fmt(im?.pacientes)} hospitalizaciones reales del MINSA que no se usaron para entrenar.
          </>
        }
      />
      {error && <div className="error">{error}</div>}

      <Cifras
        items={[
          { t: 'Hospitalizaciones evaluadas', v: fmt(im?.pacientes), s: `mortalidad real ${pct(im?.tasa_mortalidad)}` },
          { t: 'Fallecimientos', v: fmt(im?.fallecidos), s: `el modelo esperaba ${fmt(im?.fallecidos_esperados)}` },
          { t: 'Priorizados al ingreso', v: fmt(im?.priorizados), s: `umbral ${fmt((im?.umbral ?? 0) * 100, 0)} % · precisión ${pct(im?.precision)}` },
          { t: 'Fallecidos que estaban priorizados', v: im ? <>{fmt(im.pct_detectados, 1)}<small>%</small></> : '—', s: `${fmt(im?.fallecidos_detectados)} personas` },
        ]}
      />

      <div className="grilla g-5-7">
        <section className="panel pila" style={{ gap: 14 }}>
          <h2>De cada 100 personas que fallecieron</h2>
          <p style={{ fontSize: '1.05rem' }}>
            <b>{fmt(im?.pct_detectados, 0)}</b> estaban marcadas para vigilancia reforzada desde su ingreso. Las otras{' '}
            <b>{fmt(100 - (im?.pct_detectados ?? 0), 0)}</b> tenían un perfil de riesgo bajo con los datos de admisión.
          </p>
          <CienPersonas detectadas={im?.pct_detectados ?? 0} />
          <p className="nota">
            El umbral prioriza no perder casos: a cambio, de cada 100 pacientes priorizados, alrededor de {fmt((im?.precision ?? 0) * 100, 0)} fallecieron.
          </p>
        </section>
        <Comparacion titulo="Por grupo de edad" datos={(im?.por_edad ?? []).map((g) => ({ ...g, nombre: g.grupo }))} />
        <Comparacion titulo="Por dosis de vacuna previas al ingreso" datos={(im?.por_dosis ?? []).map((g) => ({ ...g, nombre: nombreDosis(g.grupo) }))} />
        <Comparacion titulo="A lo largo de la pandemia" datos={(im?.por_periodo ?? []).map((g) => ({ ...g, nombre: g.grupo }))} linea />
      </div>

      <div className="grilla g2">
        <section className="panel">
          <div className="panel-cab">
            <h2>Departamentos con mayor mortalidad hospitalaria</h2>
            <p>con al menos 100 pacientes</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>Departamento</th>
                <th className="num">Pacientes</th>
                <th className="num">Mortalidad</th>
                <th style={{ width: '34%' }}><span className="sr">Barra</span></th>
              </tr>
            </thead>
            <tbody>
              {departamentos.map((d) => (
                <tr key={d.grupo}>
                  <td>{d.grupo}</td>
                  <td className="num">{fmt(d.pacientes)}</td>
                  <td className="num">{pct(d.tasa_real)}</td>
                  <td>
                    <div className="barrita">
                      <div style={{ width: `${(100 * d.tasa_real) / maxTasa}%`, background: SERIE.a }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="nota" style={{ marginTop: 10 }}>
            Las diferencias entre regiones reflejan también su capacidad de atención (camas UCI, oxígeno). No justifican dar menos
            recursos a ninguna región.
          </p>
        </section>

        <section className="panel pila" style={{ gap: 14 }}>
          <div>
            <h2>Simulador de escenarios de vacunación</h2>
            <p className="nota" style={{ marginTop: 4 }}>
              ¿Cuántos fallecimientos esperaría el modelo si los pacientes desde cierta edad hubieran llegado con más dosis? Se
              recodifica a esos pacientes y se vuelve a predecir en paralelo.
            </p>
          </div>
          <form className="pila" onSubmit={simular} style={{ gap: 12 }}>
            <label className="campo">
              <span className="fila entre">
                Pacientes desde los <b style={{ color: 'var(--tinta)' }}>{edad} años</b>
              </span>
              <input type="range" min={0} max={90} step={5} value={edad} onChange={(e) => setEdad(Number(e.target.value))} />
            </label>
            <div className="grilla g2" style={{ gap: 12 }}>
              <label className="campo">
                Con al menos
                <select value={dosis} onChange={(e) => setDosis(Number(e.target.value))}>
                  <option value={1}>1 dosis</option>
                  <option value={2}>2 dosis</option>
                  <option value={3}>3 dosis</option>
                </select>
              </label>
              <label className="campo">
                Vacuna, si no tenían ninguna
                <select value={fabricante} onChange={(e) => setFabricante(e.target.value)}>
                  {(modelo?.categorias.fabricante ?? ['PFIZER']).filter((f) => f !== 'NINGUNA').map((f) => (
                    <option key={f} value={f}>{f.charAt(0) + f.slice(1).toLowerCase()}</option>
                  ))}
                </select>
              </label>
            </div>
            <button className="boton" disabled={calculando}>
              {calculando ? 'Calculando…' : 'Simular el escenario'}
            </button>
          </form>
          {errSim && <div className="error">{errSim}</div>}
          {sim && (
            <>
              <Cifras
                items={[
                  { t: 'Fallecimientos esperados hoy', v: fmt(sim.fallecidos_esperados_antes) },
                  { t: 'En el escenario', v: fmt(sim.fallecidos_esperados_despues), s: `${fmt(sim.pacientes_afectados)} pacientes cambian` },
                  { t: 'Evitables estimados', v: fmt(sim.fallecimientos_evitables), s: `−${fmt(sim.reduccion_pct, 1)} % · ${fmt(sim.ms, 0)} ms` },
                ]}
              />
              <div className="aviso">{sim.advertencia}</div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
