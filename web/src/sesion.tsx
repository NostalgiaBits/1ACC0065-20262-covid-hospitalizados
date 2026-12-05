import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, cuandoExpire, guardarSesion, leerSesion } from './api'
import type { Sesion } from './tipos'

interface ContextoSesion {
  sesion: Sesion | null
  ingresar: (email: string, password: string) => Promise<void>
  registrar: (nombre: string, email: string, password: string) => Promise<void>
  salir: () => void
}

const Ctx = createContext<ContextoSesion | null>(null)

function vigente(s: Sesion | null): Sesion | null {
  return s && new Date(s.expira).getTime() > Date.now() ? s : null
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(() => vigente(leerSesion<Sesion>()))

  const salir = useCallback(() => {
    guardarSesion(null)
    setSesion(null)
  }, [])

  useEffect(() => cuandoExpire(salir), [salir])

  // el token dura 1 hora: al vencer se vuelve al login
  useEffect(() => {
    if (!sesion) return
    const falta = new Date(sesion.expira).getTime() - Date.now()
    const t = setTimeout(salir, Math.max(0, falta))
    return () => clearTimeout(t)
  }, [sesion, salir])

  const ingresar = useCallback(async (email: string, password: string) => {
    const r = await api<Sesion>('/login', { email, password })
    const s: Sesion = { token: r.token, email: r.email, rol: r.rol, expira: r.expira }
    guardarSesion(s)
    setSesion(s)
  }, [])

  const registrar = useCallback(
    async (nombre: string, email: string, password: string) => {
      await api('/registro', { nombre, email, password })
      await ingresar(email, password)
    },
    [ingresar],
  )

  return <Ctx.Provider value={{ sesion, ingresar, registrar, salir }}>{children}</Ctx.Provider>
}

export function useSesion() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSesion fuera del proveedor')
  return c
}
