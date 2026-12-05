// cliente de la API: todas las rutas pasan por /api (proxy hacia el servicio en Go)
export class ErrorApi extends Error {
  estado: number
  constructor(mensaje: string, estado: number) {
    super(mensaje)
    this.estado = estado
  }
}

const CLAVE = 'smartlife.sesion'

export function tokenGuardado(): string | null {
  try {
    const s = sessionStorage.getItem(CLAVE)
    return s ? (JSON.parse(s).token as string) : null
  } catch {
    return null
  }
}

export function guardarSesion(valor: unknown | null) {
  try {
    if (valor === null) sessionStorage.removeItem(CLAVE)
    else sessionStorage.setItem(CLAVE, JSON.stringify(valor))
  } catch {
    /* sin almacenamiento: la sesion dura lo que la pestana */
  }
}

export function leerSesion<T>(): T | null {
  try {
    const s = sessionStorage.getItem(CLAVE)
    return s ? (JSON.parse(s) as T) : null
  } catch {
    return null
  }
}

let alExpirar: () => void = () => {}
export function cuandoExpire(f: () => void) {
  alExpirar = f
}

export async function api<T>(ruta: string, cuerpo?: unknown, metodo?: string): Promise<T> {
  const cabeceras: Record<string, string> = {}
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json'
  const token = tokenGuardado()
  if (token) cabeceras['Authorization'] = `Bearer ${token}`
  const r = await fetch('/api' + ruta, {
    method: metodo ?? (cuerpo !== undefined ? 'POST' : 'GET'),
    headers: cabeceras,
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  })
  const texto = await r.text()
  let datos: unknown = null
  try {
    datos = texto ? JSON.parse(texto) : null
  } catch {
    datos = texto
  }
  if (!r.ok) {
    if (r.status === 401 && token && ruta !== '/login') alExpirar()
    const msg = (datos as { error?: string } | null)?.error ?? `Error ${r.status}`
    throw new ErrorApi(msg, r.status)
  }
  return datos as T
}

// miles con espacio fino y decimales con punto, como en el informe: 28 644 · 76.5
export const fmt = (n: number | undefined, dec = 0) =>
  n === undefined || n === null || Number.isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/,/g, ' ')

export const pct = (x: number | undefined, dec = 1) => (x === undefined ? '—' : `${fmt(x * 100, dec)} %`)

export const nombreVariable = (v: string) =>
  v
    .replace('edad_z', 'Edad')
    .replace('sexo=M', 'Sexo masculino')
    .replace(/^dosis=(.*)$/, 'Dosis previas: $1')
    .replace(/^fabricante=(.*)$/, 'Vacuna: $1')
    .replace(/^dep=(.*)$/, 'Departamento: $1')
    .replace(/^periodo=(.*)$/, 'Periodo: $1')
