import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { fmt, pct } from '../api'
import { Cabecera, CienPersonas, Cifras, EJES, SERIE, useDatos } from '../comunes'
import { useSesion } from '../sesion'
import { useTiempoReal } from '../tiempoReal'
import type { Impacto, Modelo } from '../tipos'

export default function Inicio() {
  const { sesion } = useSesion()
  const { metricas } = useTiempoReal()
  const modelo = useDatos<Modelo>('/modelo', metricas?.entrenamientos)
  const impacto = useDatos<Impacto>('/impacto', modelo.datos?.version)
  const m = modelo.datos
  const im = impacto.datos
  const lat = metricas?.latencia_predecir

  return (
    <div className="pila">
      <Cabecera
        ceja="01 · Inicio"
        titulo="Quién necesita vigilancia reforzada desde el ingreso"
        texto={<>Hola, {sesion?.email}. Evalúa a un paciente con los datos de admisión o revisa qué tan bien prioriza el modelo a los pacientes reales.</>}
        extra={
          <Link className="boton" to="/simular">
            Evaluar un paciente
          </Link>
        }
      />

      <Cifras
        items={[
          { t: 'Modelo vigente', v: m ? `v${m.version}` : '—', s: m ? `AUC ${fmt(m['metricas_umbral_0.5'].auc, 3)} sobre pacientes reales` : 'cargando…' },
          { t: 'Nodos del clúster', v: metricas ? <>{metricas.nodos_activos}<small>/ {metricas.nodos.length}</small></> : '—', s: metricas?.entrenando ? 'entrenando ahora' : 'listos para entrenar' },
          { t: 'Respuesta de /predecir (p95)', v: lat?.p95_ms !== undefined ? <>{fmt(lat.p95_ms, 2)}<small>ms</small></> : '—', s: `límite 100 ms · ${fmt(metricas?.predicciones)} consultas` },
          { t: 'Pacientes priorizados', v: im ? fmt(im.priorizados) : '—', s: im ? `de ${fmt(im.pacientes)} hospitalizados reales` : 'cargando…' },
        ]}
      />

      <div className="grilla g-5-7">
        <section className="panel pila" style={{ gap: 16 }}>
          <div>
            <h2>De cada 100 personas que fallecieron</h2>
            <p className="nota" style={{ marginTop: 4 }}>
              {im ? (
                <>
                  <b style={{ color: 'var(--tinta)' }}>{fmt(im.pct_detectados, 0)}</b> ya estaban marcadas como prioritarias al ingresar.
                </>
              ) : (
                'Calculando sobre los pacientes reales…'
              )}
            </p>
          </div>
          <CienPersonas detectadas={im?.pct_detectados ?? 0} />
          <div className="fila nota">
            <span className="fila" style={{ gap: 6 }}>
              <i style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--acento)', display: 'inline-block' }} /> priorizada a tiempo
            </span>
            <span className="fila" style={{ gap: 6 }}>
              <i style={{ width: 10, height: 10, borderRadius: 2, boxShadow: 'inset 0 0 0 1.5px var(--linea-2)', display: 'inline-block' }} /> no priorizada
            </span>
          </div>
          <Link to="/impacto" className="boton sec">
            Ver el impacto por edad, vacunación y región
          </Link>
        </section>
        <section className="panel">
          <div className="panel-cab">
            <h2>Mortalidad real y riesgo estimado por edad</h2>
            <p>{fmt(im?.pacientes)} pacientes que el modelo no vio al entrenar</p>
          </div>
          <div style={{ height: 290 }}>
            <ResponsiveContainer>
              <BarChart data={im?.por_edad ?? []} barGap={2} barCategoryGap="28%">
                <CartesianGrid stroke={EJES.rejilla} vertical={false} />
                <XAxis dataKey="grupo" stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} />
                <YAxis tickFormatter={(v) => `${Math.round(v * 100)} %`} stroke={EJES.eje} tick={{ fill: EJES.tinta, fontSize: 13 }} tickLine={false} axisLine={false} width={48} />
                <Tooltip itemStyle={{ color: '#17202a' }} formatter={(v) => pct(Number(v))} cursor={{ fill: '#eaf0ee' }} />
                <Legend iconType="circle" />
                <Bar dataKey="tasa_real" name="Mortalidad real" fill={SERIE.a} radius={[4, 4, 0, 0]} />
                <Bar dataKey="riesgo_medio" name="Riesgo estimado por el modelo" fill={SERIE.b} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="aviso" style={{ marginTop: 12 }}>
            {im?.aviso ?? 'Apoya la priorización de recursos; no reemplaza el juicio clínico ni debe usarse para negar atención.'}
          </div>
        </section>
      </div>
      {(modelo.error || impacto.error) && <div className="error">{modelo.error || impacto.error}</div>}
    </div>
  )
}
