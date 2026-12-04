import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { fmt, pct } from '../api'
import { Cabecera, COLORES, Kpi, useDatos } from '../comunes'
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

  return (
    <div className="pila">
      <Cabecera
        titulo="Panel de inicio"
        texto={
          <>
            Hola, {sesion?.email}. SmartLife estima el riesgo de fallecimiento de pacientes hospitalizados por COVID-19 para
            ayudar a decidir <b>a quién vigilar más de cerca desde el ingreso</b>.
          </>
        }
        extra={
          <Link className="boton" to="/simular" style={{ textDecoration: 'none' }}>
            Simular un paciente
          </Link>
        }
      />

      <div className="grilla g4">
        <Kpi
          titulo="Modelo vigente"
          valor={m ? `v${m.version}` : '—'}
          sub={m ? `AUC ${fmt(m['metricas_umbral_0.5'].auc, 3)} · ${fmt(m.filas_entrenamiento)} filas` : 'cargando…'}
        />
        <Kpi
          titulo="Nodos del clúster activos"
          valor={metricas ? `${metricas.nodos_activos} / ${metricas.nodos.length}` : '—'}
          sub={metricas?.entrenando ? 'entrenando ahora' : 'topología en estrella, TCP'}
        />
        <Kpi
          titulo="Latencia p95 de /predecir"
          valor={metricas?.latencia_predecir.p95_ms !== undefined ? `${fmt(metricas.latencia_predecir.p95_ms, 2)} ms` : '—'}
          sub={`límite 100 ms · ${fmt(metricas?.predicciones)} predicciones`}
        />
        <Kpi
          titulo="Fallecimientos detectados"
          valor={im ? `${fmt(im.pct_detectados, 1)} %` : '—'}
          sub={im ? `${fmt(im.fallecidos_detectados)} de ${fmt(im.fallecidos)} pacientes reales` : 'cargando…'}
        />
      </div>

      <div className="grilla g2">
        <div className="panel">
          <h2>Mortalidad real y riesgo estimado por edad</h2>
          <p className="nota">28 644 pacientes reales que el modelo nunca vio al entrenar.</p>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={im?.por_edad ?? []}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="grupo" />
                <YAxis tickFormatter={(v) => `${Math.round(v * 100)} %`} />
                <Tooltip formatter={(v) => pct(Number(v))} />
                <Legend />
                <Bar dataKey="tasa_real" name="Mortalidad real" fill={COLORES.marino} radius={[4, 4, 0, 0]} />
                <Bar dataKey="riesgo_medio" name="Riesgo estimado" fill={COLORES.verde} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel pila">
          <h2>Qué aporta el sistema</h2>
          {im && (
            <p>
              De <b>{fmt(im.pacientes)}</b> hospitalizados reales, fallecieron <b>{fmt(im.fallecidos)}</b> ({pct(im.tasa_mortalidad)}).
              Con el umbral {fmt(im.umbral, 2)}, el modelo habría marcado como prioritarios a <b>{fmt(im.priorizados)}</b>{' '}
              pacientes, entre ellos <b>{fmt(im.fallecidos_detectados)}</b> de los que fallecieron: el {fmt(im.pct_detectados, 1)} %
              habría recibido vigilancia reforzada desde el ingreso.
            </p>
          )}
          <div className="grilla g2">
            <Kpi titulo="Pacientes priorizados" valor={fmt(im?.priorizados)} sub={`precisión ${pct(im?.precision)}`} />
            <Kpi titulo="Predicciones servidas" valor={fmt(metricas?.predicciones)} sub={`${fmt(metricas?.predicciones_por_seg, 1)} por segundo`} />
          </div>
          <div className="aviso">{im?.aviso ?? 'Apoya la priorización de recursos; no reemplaza el juicio clínico.'}</div>
          <Link to="/impacto" className="boton sec" style={{ textAlign: 'center', textDecoration: 'none' }}>
            Ver el análisis de impacto social
          </Link>
        </div>
      </div>
      {(modelo.error || impacto.error) && <div className="error">{modelo.error || impacto.error}</div>}
    </div>
  )
}
