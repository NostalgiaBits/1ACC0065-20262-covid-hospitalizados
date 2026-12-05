import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useSesion } from './sesion'
import type { Entrenamiento, EstadoNodo, MetricasVivo } from './tipos'

// estado que llega por WebSocket desde la API (/ws): metricas cada 2 s, avance del entrenamiento y logs
export type EstadoConexion = 'conectando' | 'conectado' | 'desconectado'

export interface PuntoLatencia {
  hora: string
  p50: number
  p95: number
  p99: number
  pps: number
}

export interface EntrenamientoVivo {
  activo: boolean
  epocas: number
  tasa: number
  nodosPedidos: number
  usuario: string
  epoca: number
  perdidas: number[]
  ms: number
  reasignaciones: number
  nodos: EstadoNodo[]
  fin?: Entrenamiento
  error?: string
}

interface ContextoVivo {
  conexion: EstadoConexion
  metricas: MetricasVivo | null
  historial: PuntoLatencia[]
  entrenamiento: EntrenamientoVivo | null
  logs: string[]
  mensajes: number
}

const Ctx = createContext<ContextoVivo | null>(null)

interface Mensaje {
  tipo: string
  datos: any
  hora: string
}

export function ProveedorTiempoReal({ children }: { children: ReactNode }) {
  const { sesion } = useSesion()
  const [conexion, setConexion] = useState<EstadoConexion>('desconectado')
  const [metricas, setMetricas] = useState<MetricasVivo | null>(null)
  const [historial, setHistorial] = useState<PuntoLatencia[]>([])
  const [entrenamiento, setEntrenamiento] = useState<EntrenamientoVivo | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [mensajes, setMensajes] = useState(0)
  const reintento = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!sesion) return
    let ws: WebSocket | null = null
    let cerrado = false

    const conectar = () => {
      setConexion('conectando')
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(sesion.token)}`)
      ws.onopen = () => setConexion('conectado')
      ws.onclose = () => {
        setConexion('desconectado')
        if (!cerrado) reintento.current = window.setTimeout(conectar, 3000)
      }
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as Mensaje
        setMensajes((n) => n + 1)
        switch (m.tipo) {
          case 'metricas': {
            const d = m.datos as MetricasVivo
            setMetricas(d)
            const l = d.latencia_predecir
            setHistorial((h) =>
              [
                ...h,
                {
                  hora: new Date(m.hora).toLocaleTimeString('es-PE'),
                  p50: l.p50_ms ?? 0,
                  p95: l.p95_ms ?? 0,
                  p99: l.p99_ms ?? 0,
                  pps: d.predicciones_por_seg,
                },
              ].slice(-60),
            )
            break
          }
          case 'entrenamiento_inicio':
            setEntrenamiento({
              activo: true,
              epocas: m.datos.epocas,
              tasa: m.datos.tasa,
              nodosPedidos: m.datos.nodos,
              usuario: m.datos.usuario,
              epoca: 0,
              perdidas: [],
              ms: 0,
              reasignaciones: 0,
              nodos: [],
            })
            break
          case 'entrenamiento_epoca':
            setEntrenamiento((e) =>
              e
                ? {
                    ...e,
                    epoca: m.datos.epoca,
                    perdidas: [...e.perdidas, ...(m.datos.perdidas as number[])],
                    ms: m.datos.ms,
                    reasignaciones: m.datos.reasignaciones,
                    nodos: m.datos.nodos,
                  }
                : e,
            )
            break
          case 'entrenamiento_fin':
            setEntrenamiento((e) => (e ? { ...e, activo: false, fin: m.datos as Entrenamiento, nodos: m.datos.nodos } : e))
            break
          case 'entrenamiento_error':
            setEntrenamiento((e) => (e ? { ...e, activo: false, error: m.datos.error } : e))
            break
          case 'log':
            setLogs((l) => [...l, m.datos as string].slice(-300))
            break
        }
      }
    }
    conectar()
    return () => {
      cerrado = true
      window.clearTimeout(reintento.current)
      ws?.close()
      setConexion('desconectado')
    }
  }, [sesion])

  return (
    <Ctx.Provider value={{ conexion, metricas, historial, entrenamiento, logs, mensajes }}>{children}</Ctx.Provider>
  )
}

export function useTiempoReal() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useTiempoReal fuera del proveedor')
  return c
}
