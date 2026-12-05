import { useState, type FormEvent } from 'react'
import { useSesion } from '../sesion'

export default function Acceso() {
  const { ingresar, registrar } = useSesion()
  const [modo, setModo] = useState<'ingresar' | 'registrar'>('ingresar')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      if (modo === 'ingresar') await ingresar(email, password)
      else await registrar(nombre, email, password)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="acceso">
      <section className="lado">
        <div className="marca">
          <div className="logo">SL</div>
          <div>
            <b>SmartLife</b>
            <small>Riesgo COVID-19 hospitalario</small>
          </div>
        </div>
        <h1>¿A qué pacientes conviene vigilar más de cerca desde el ingreso?</h1>
        <p>
          Estimamos la probabilidad de fallecimiento de un paciente hospitalizado por COVID-19 a partir de su edad, sexo,
          vacunación previa, región y momento de la pandemia, con un modelo entrenado en un clúster distribuido sobre más de un
          millón de registros del MINSA.
        </p>
        <ul>
          <li>Predicción en menos de 100 ms, con los factores que la explican.</li>
          <li>Impacto social medido sobre 28 644 pacientes reales.</li>
          <li>Entrenamiento distribuido en 3 nodos, visible en tiempo real.</li>
        </ul>
        <div className="aviso" style={{ background: 'rgba(255,255,255,.08)', color: '#f6dcae' }}>
          Herramienta de apoyo para priorizar vigilancia y recursos. No reemplaza el juicio clínico ni debe usarse para negar
          atención.
        </div>
      </section>
      <section className="formulario">
        <form onSubmit={enviar} className="panel">
          <h2>{modo === 'ingresar' ? 'Ingresar' : 'Crear cuenta'}</h2>
          <div className="segmentos">
            <button type="button" className={modo === 'ingresar' ? 'sel' : ''} onClick={() => setModo('ingresar')}>
              Ingresar
            </button>
            <button type="button" className={modo === 'registrar' ? 'sel' : ''} onClick={() => setModo('registrar')}>
              Crear cuenta
            </button>
          </div>
          {modo === 'registrar' && (
            <label className="campo">
              Nombre
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
            </label>
          )}
          <label className="campo">
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
          </label>
          <label className="campo">
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={modo === 'registrar' ? 8 : undefined}
              autoComplete={modo === 'ingresar' ? 'current-password' : 'new-password'}
            />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="boton" disabled={enviando}>
            {enviando ? 'Validando…' : modo === 'ingresar' ? 'Ingresar' : 'Crear cuenta e ingresar'}
          </button>
          <p className="nota">
            Las cuentas nuevas tienen rol de usuario. El entrenamiento y el panel del clúster requieren rol de administrador
            (token JWT de 1 hora).
          </p>
        </form>
      </section>
    </div>
  )
}
