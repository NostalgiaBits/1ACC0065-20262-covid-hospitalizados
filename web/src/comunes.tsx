import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { api, fmt } from './api'
import type { EstadoNodo } from './tipos'

// colores de los graficos: series validadas para daltonismo; estados solo para riesgo y salud
export const SERIE = { a: '#257de0', b: '#f47230', c: '#00b894' }
export const ESTADO = { bien: '#0aac23', alerta: '#fbb315', critico: '#dc3c3d' }
export const EJES = { rejilla: '#ebe7df', eje: '#c9c4ba', tinta: '#55606c' }

export function Logo({ tam = 34 }: { tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="9" fill="#0e5f57" />
      <path d="M5 19h6l2.5-6 4 11 3.5-8 1.8 3H29" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Cabecera({ ceja, titulo, texto, extra }: { ceja: string; titulo: string; texto?: ReactNode; extra?: ReactNode }) {
  return (
    <header className="cabecera" data-entra>
      <div>
        <div className="ceja">{ceja}</div>
        <h1>{titulo}</h1>
        {texto && <p className="lede">{texto}</p>}
      </div>
      {extra}
    </header>
  )
}

export interface Cifra {
  t: string
  v: ReactNode
  s?: ReactNode
}

export function Cifras({ items }: { items: Cifra[] }) {
  return (
    <div className="cifras" style={{ '--n': items.length } as CSSProperties}>
      {items.map((c) => (
        <div className="cifra" key={c.t}>
          <div className="t">{c.t}</div>
          <div className="v">{c.v}</div>
          {c.s && <div className="s">{c.s}</div>}
        </div>
      ))}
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

export function nivel(r: string) {
  return r === 'alto' ? 'critico' : r === 'medio' ? 'alerta' : 'bien'
}

// escala de triaje: bajo (< umbral), medio (umbral a 50 %), alto (>= 50 %), con el paciente marcado
export function EscalaRiesgo({ p, umbral, comparar }: { p: number; umbral: number; comparar?: number }) {
  const u = Math.round(umbral * 100)
  return (
    <div className={comparar !== undefined ? 'escala con-comparacion' : 'escala'} role="img" aria-label={`Riesgo ${fmt(p * 100, 1)} % en una escala de 0 a 100 %; prioridad desde ${u} %`}>
      <div className="punto" style={{ left: `${p * 100}%` }}>
        <b>{fmt(p * 100, 1)} %</b>
        <i />
      </div>
      <div className="bandas">
        <div style={{ width: `${u}%`, background: '#cdebd2' }} />
        <div style={{ width: `${50 - u}%`, background: '#fbe3a6' }} />
        <div style={{ width: '50%', background: '#f5c3c2' }} />
      </div>
      <div className="marcas">
        <span style={{ left: `${u / 2}%` }}>Bajo</span>
        <span style={{ left: `${u}%`, color: '#17202a', fontWeight: 600 }}>▲ prioridad {u} %</span>
        <span style={{ left: `${(u + 50) / 2}%` }}>Medio</span>
        <span style={{ left: '75%' }}>Alto</span>
      </div>
      {comparar !== undefined && (
        <div className="punto fantasma" style={{ left: `${comparar * 100}%` }}>
          <b>con 3 dosis: {fmt(comparar * 100, 1)} %</b>
          <i />
        </div>
      )}
    </div>
  )
}

// 100 personas que fallecieron: cuantas estaban marcadas como prioritarias al ingreso
export function CienPersonas({ detectadas }: { detectadas: number }) {
  const n = Math.round(detectadas)
  return (
    <div className="waffle" role="img" aria-label={`${n} de cada 100 fallecidos estaban priorizados`}>
      {Array.from({ length: 100 }, (_, i) => (
        <i key={i} className={i < n ? '' : 'no'} />
      ))}
    </div>
  )
}

// topologia en estrella: la API al centro y los nodos alrededor; con pulsos mientras se entrena
export function Estrella({ nodos, activo }: { nodos: EstadoNodo[]; activo: boolean }) {
  const W = 460
  const H = 250
  const cx = W / 2
  const cy = 128
  const pos = [
    { x: 74, y: 52 },
    { x: W - 74, y: 52 },
    { x: cx, y: H - 30 },
  ]
  const lista = nodos.length ? nodos : [0, 1, 2].map((i) => ({ dir: `nodo${i + 1}`, nodo: `nodo${i + 1}`, activo: false } as EstadoNodo))
  return (
    <svg className="estrella" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Topología en estrella: la API coordina a los nodos por TCP">
      {lista.slice(0, 3).map((n, i) => (
        <g key={n.dir}>
          <line className={n.activo ? 'arista' : 'arista caida'} x1={cx} y1={cy} x2={pos[i].x} y2={pos[i].y} />
          {activo && n.activo && (
            <>
              <line className="pulso" x1={cx} y1={cy} x2={pos[i].x} y2={pos[i].y} />
              <line className="pulso vuelta" x1={cx + 4} y1={cy + 4} x2={pos[i].x + 4} y2={pos[i].y + 4} />
            </>
          )}
        </g>
      ))}
      <g>
        <rect x={cx - 80} y={cy - 24} width="160" height="48" rx="10" fill="#17202a" />
        <text x={cx} y={cy - 3} textAnchor="middle" fill="#fff" fontSize="13" fontWeight="600">API coordinadora</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fill="#9fb0bf" fontSize="11">suma gradientes · escribe w</text>
      </g>
      {lista.slice(0, 3).map((n, i) => (
        <g key={n.dir + 'n'}>
          <rect x={pos[i].x - 60} y={pos[i].y - 22} width="120" height="44" rx="10" fill="#fff" stroke={n.activo ? ESTADO.bien : ESTADO.critico} strokeWidth="2" />
          <circle cx={pos[i].x - 46} cy={pos[i].y - 6} r="4" fill={n.activo ? ESTADO.bien : ESTADO.critico} />
          <text x={pos[i].x - 36} y={pos[i].y - 2} fill="#17202a" fontSize="13" fontWeight="600">{n.nodo || `nodo${i + 1}`}</text>
          <text x={pos[i].x - 50} y={pos[i].y + 14} fill="#55606c" fontSize="11">
            {!n.activo ? 'sin respuesta' : n.peticiones ? `${fmt(n.peticiones)} gradientes` : `listo · ${fmt(n.filas)} filas`}
          </text>
        </g>
      ))}
    </svg>
  )
}
