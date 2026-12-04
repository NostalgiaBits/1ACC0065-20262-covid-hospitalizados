export type Rol = 'admin' | 'usuario'

export interface Sesion {
  token: string
  email: string
  rol: Rol
  expira: string
}

export interface Metricas {
  auc: number
  exactitud: number
  precision: number
  recall: number
  f1: number
  umbral: number
}

export interface Modelo {
  version: number
  origen: string
  columnas: string[]
  odds_ratios: Record<string, number>
  'metricas_umbral_0.5': Metricas
  metricas_mejor_f1: Metricas
  epocas: number
  filas_entrenamiento: number
  filas_prueba: number
  categorias: {
    sexo: string[]
    dosis_previas: number[]
    fabricante: string[]
    departamento: string[]
    periodo: string[]
    edad: [number, number]
  }
}

export interface Paciente {
  edad: number
  sexo: string
  dosis_previas: number
  fabricante: string
  departamento: string
  periodo: string
}

export interface Factor {
  variable: string
  contribucion: number
  odds_ratio: number
}

export interface Prediccion {
  probabilidad: number
  porcentaje: string
  riesgo: 'bajo' | 'medio' | 'alto'
  prioritario: boolean
  umbral: number
  factores: Factor[]
  modelo_version: number
  cache: 'hit' | 'miss'
  latencia_ms: number
  aviso: string
}

export interface Grupo {
  grupo: string
  pacientes: number
  fallecidos: number
  tasa_real: number
  riesgo_medio: number
  priorizados: number
}

export interface Impacto {
  pregunta: string
  modelo_version: number
  pacientes: number
  fallecidos: number
  tasa_mortalidad: number
  umbral: number
  priorizados: number
  fallecidos_detectados: number
  pct_detectados: number
  precision: number
  fallecidos_esperados: number
  por_edad: Grupo[]
  por_dosis: Grupo[]
  por_periodo: Grupo[]
  por_departamento: Grupo[]
  ms: number
  aviso: string
}

export interface Simulacion {
  modelo_version: number
  escenario: { edad_minima: number; dosis: number; fabricante: string }
  pacientes: number
  pacientes_afectados: number
  fallecidos_esperados_antes: number
  fallecidos_esperados_despues: number
  fallecimientos_evitables: number
  reduccion_pct: number
  ms: number
  advertencia: string
}

export interface Uso {
  cpu_pct: number
  mem_mb: number
  goroutines: number
}

export interface EstadoNodo {
  dir: string
  nodo: string
  activo: boolean
  filas: number
  peticiones: number
  ms_calculo: number
  fallos: number
  ultimo_error?: string
  uso?: Uso
}

export interface Latencias {
  muestras: number
  media_ms?: number
  p50_ms?: number
  p95_ms?: number
  p99_ms?: number
  max_ms?: number
  bajo_100ms_pct?: number
}

export interface MetricasVivo {
  predicciones: number
  cache_hits: number
  errores_validacion: number
  entrenamientos: number
  activo_desde: string
  latencia_predecir: Latencias
  predicciones_por_seg: number
  nodos: EstadoNodo[]
  nodos_activos: number
  api: Uso
  clientes_ws: number
  entrenando: boolean
}

export interface Entrenamiento {
  version: number
  fecha: string
  usuario: string
  epocas: number
  tasa: number
  nodos_usados: number
  filas: number
  ms: number
  ms_por_epoca: number
  reasignaciones: number
  perdida_final: number
  auc: number
  f1: number
  nodos: EstadoNodo[]
}
