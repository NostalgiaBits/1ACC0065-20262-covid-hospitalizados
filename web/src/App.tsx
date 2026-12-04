import type { ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { useSesion } from './sesion'
import { useTiempoReal } from './tiempoReal'
import Acceso from './paginas/Acceso'
import Inicio from './paginas/Inicio'
import SimularPaciente from './paginas/SimularPaciente'
import ImpactoSocial from './paginas/ImpactoSocial'
import Entrenamiento from './paginas/Entrenamiento'
import PanelAdmin from './paginas/PanelAdmin'

function EstadoWS() {
  const { conexion } = useTiempoReal()
  const clase = conexion === 'conectado' ? 'ok' : conexion === 'conectando' ? 'medio' : 'mal'
  const texto = conexion === 'conectado' ? 'Tiempo real conectado' : conexion === 'conectando' ? 'Conectando…' : 'Sin conexión en vivo'
  return <span className={`pildora ${clase}`}>{texto}</span>
}

function SoloAdmin({ children }: { children: ReactNode }) {
  const { sesion } = useSesion()
  if (sesion?.rol !== 'admin')
    return <div className="error">Esta sección es solo para administradores. La API también la protege (responde 403).</div>
  return <>{children}</>
}

export default function App() {
  const { sesion, salir } = useSesion()
  const navegar = useNavigate()
  if (!sesion) return <Acceso />
  const admin = sesion.rol === 'admin'

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <div className="logo">SL</div>
          <div>
            <b>SmartLife</b>
            <small>Riesgo COVID-19 hospitalario</small>
          </div>
        </div>
        <nav className="menu">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'activo' : '')}>Inicio</NavLink>
          <NavLink to="/simular" className={({ isActive }) => (isActive ? 'activo' : '')}>Simular paciente</NavLink>
          <NavLink to="/impacto" className={({ isActive }) => (isActive ? 'activo' : '')}>Impacto social</NavLink>
          {admin && (
            <>
              <span className="seccion">Administración</span>
              <NavLink to="/entrenamiento" className={({ isActive }) => (isActive ? 'activo' : '')}>Entrenamiento distribuido</NavLink>
              <NavLink to="/admin" className={({ isActive }) => (isActive ? 'activo' : '')}>Panel del clúster</NavLink>
            </>
          )}
        </nav>
        <div className="usuario">
          <div className="email">{sesion.email}</div>
          <div style={{ margin: '6px 0 10px' }}>
            <span className={`pildora ${admin ? 'medio' : 'ok'}`}>{admin ? 'Administrador' : 'Usuario'}</span>
          </div>
          <EstadoWS />
          <button
            className="boton sec"
            style={{ width: '100%', marginTop: 10 }}
            onClick={() => {
              salir()
              navegar('/')
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
      <main className="contenido">
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/simular" element={<SimularPaciente />} />
          <Route path="/impacto" element={<ImpactoSocial />} />
          <Route path="/entrenamiento" element={<SoloAdmin><Entrenamiento /></SoloAdmin>} />
          <Route path="/admin" element={<SoloAdmin><PanelAdmin /></SoloAdmin>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
