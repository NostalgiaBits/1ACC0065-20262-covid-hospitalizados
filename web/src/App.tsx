import type { ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { Logo } from './comunes'
import { useSesion } from './sesion'
import { useTiempoReal } from './tiempoReal'
import Acceso from './paginas/Acceso'
import Inicio from './paginas/Inicio'
import SimularPaciente from './paginas/SimularPaciente'
import ImpactoSocial from './paginas/ImpactoSocial'
import Entrenamiento from './paginas/Entrenamiento'
import PanelAdmin from './paginas/PanelAdmin'

function EstadoVivo() {
  const { conexion, metricas } = useTiempoReal()
  if (conexion !== 'conectado')
    return <span className={`etiqueta ${conexion === 'conectando' ? 'alerta' : 'critico'}`}>{conexion === 'conectando' ? 'Conectando…' : 'Sin datos en vivo'}</span>
  return (
    <span className="etiqueta bien viva">
      En vivo · {metricas ? `${metricas.nodos_activos}/${metricas.nodos.length} nodos` : 'conectado'}
    </span>
  )
}

function SoloAdmin({ children }: { children: ReactNode }) {
  const { sesion } = useSesion()
  if (sesion?.rol !== 'admin')
    return (
      <div className="error" data-entra>
        Esta sección es solo para administradores. La API también la protege: responde 403 a un usuario sin ese rol.
      </div>
    )
  return <>{children}</>
}

const enlace = ({ isActive }: { isActive: boolean }) => (isActive ? 'activo' : '')

export default function App() {
  const { sesion, salir } = useSesion()
  const navegar = useNavigate()
  if (!sesion) return <Acceso />
  const admin = sesion.rol === 'admin'

  return (
    <div className="app">
      <aside className="riel">
        <NavLink to="/" className="marca" aria-label="SmartLife, inicio">
          <Logo />
          <div>
            <b>SmartLife</b>
            <small>Riesgo COVID-19 al ingreso</small>
          </div>
        </NavLink>
        <nav className="menu" aria-label="Secciones">
          <NavLink to="/" end className={enlace}><span>01</span>Inicio</NavLink>
          <NavLink to="/simular" className={enlace}><span>02</span>Evaluar un paciente</NavLink>
          <NavLink to="/impacto" className={enlace}><span>03</span>Impacto social</NavLink>
          {admin && (
            <>
              <div className="grupo">Administración</div>
              <NavLink to="/entrenamiento" className={enlace}><span>04</span>Entrenar el modelo</NavLink>
              <NavLink to="/admin" className={enlace}><span>05</span>Clúster y métricas</NavLink>
            </>
          )}
        </nav>
        <div className="sesion">
          <EstadoVivo />
          <div className="email">{sesion.email}</div>
          <div className="fila entre">
            <span className={`etiqueta ${admin ? 'alerta' : 'neutra'}`}>{admin ? 'Administrador' : 'Usuario'}</span>
            <button
              className="boton sec"
              style={{ minHeight: 36, padding: '0 12px' }}
              onClick={() => {
                salir()
                navegar('/')
              }}
            >
              Salir
            </button>
          </div>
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
