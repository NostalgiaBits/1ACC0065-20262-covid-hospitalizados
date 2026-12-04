import { useEffect, useState, type ReactNode } from 'react'
import { api } from './api'

export function Kpi({ titulo, valor, sub }: { titulo: string; valor: ReactNode; sub?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="t">{titulo}</div>
      <div className="v">{valor}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  )
}

export function Cabecera({ titulo, texto, extra }: { titulo: string; texto?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="cabecera">
      <div>
        <h1>{titulo}</h1>
        {texto && <p>{texto}</p>}
      </div>
      {extra}
    </div>
  )
}

// GET con estado de carga y error; se vuelve a pedir cuando cambia `clave`
export function useDatos<T>(ruta: string, clave: unknown = 0) {
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    api<T>(ruta)
      .then((d) => vivo && (setDatos(d), setError('')))
      .catch((e) => vivo && setError((e as Error).message))
    return () => {
      vivo = false
    }
  }, [ruta, clave])
  return { datos, error }
}

export const COLORES = { marino: '#1f3a5f', verde: '#2a9d8f', ambar: '#e9a23b', rojo: '#c8414b', gris: '#9aa8b6' }

export function colorRiesgo(r: string) {
  return r === 'alto' ? COLORES.rojo : r === 'medio' ? COLORES.ambar : COLORES.verde
}
