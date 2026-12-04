import { useState, type FormEvent } from 'react'
import { fmt } from '../api'
import { Cifras, Logo, useDatos } from '../comunes'
import type { Impacto } from '../tipos'
import { useSesion } from '../sesion'

export default function Acceso() {
  const { ingresar, registrar } = useSesion()
  const [modo, setModo] = useState<'ingresar' | 'registrar'>('ingresar')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const { datos: im } = useDatos<Impacto>('/impacto')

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
          <Logo tam={38} />
          <div>
            <b>SmartLife</b>
            <small>Riesgo COVID-19 al ingreso</small>
          </div>
        </div>
        <div data-entra>
          <div className="ceja">Apoyo a la decisión en admisión hospitalaria</div>
          <h1>¿A qué pacientes con COVID-19 conviene vigilar más de cerca desde que ingresan?</h1>
          <p className="lede">
            SmartLife estima el riesgo de fallecimiento con lo que se sabe al ingreso: edad, sexo, dosis de vacuna previas, región y
            momento de la pandemia. El modelo aprendió de las hospitalizaciones registradas por el MINSA y se entrena en un clúster
            de tres nodos.
          </p>
        </div>
        <div className="pila" style={{ gap: 14 }}>
          <Cifras
            items={[
              { t: 'Pacientes reales evaluados', v: im ? fmt(im.pacientes) : '—', s: 'nunca vistos al entrenar' },
              { t: 'Fallecimientos detectados', v: im ? <>{fmt(im.pct_detectados, 1)}<small>%</small></> : '—', s: 'estaban entre los priorizados' },
              { t: 'Respuesta de la API', v: <>&lt; 5<small>ms</small></>, s: 'p99 medido; límite 100 ms' },
            ]}
          />
          <div className="aviso">Orienta la vigilancia y los recursos. No reemplaza el juicio clínico ni sirve para negar atención.</div>
        </div>
      </section>
      <section className="formulario">
        <form onSubmit={enviar}>
          <div className="segmentos" style={{ alignSelf: 'flex-start' }}>
            <button type="button" className={modo === 'ingresar' ? 'sel' : ''} onClick={() => setModo('ingresar')}>
              Ingresar
            </button>
            <button type="button" className={modo === 'registrar' ? 'sel' : ''} onClick={() => setModo('registrar')}>
              Crear cuenta
            </button>
          </div>
          <h2 style={{ fontSize: '1.4rem' }}>{modo === 'ingresar' ? 'Ingresa a tu cuenta' : 'Crea tu cuenta'}</h2>
          {modo === 'registrar' && (
            <label className="campo">
              Nombre
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoComplete="name" />
            </label>
          )}
          <label className="campo">
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" placeholder="nombre@hospital.pe" />
          </label>
          <label className="campo">
            Contraseña {modo === 'registrar' && <span className="nota">(mínimo 8 caracteres)</span>}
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
          <button className="boton ancho" disabled={enviando}>
            {enviando ? 'Validando…' : modo === 'ingresar' ? 'Ingresar' : 'Crear cuenta e ingresar'}
          </button>
          <p className="nota">
            Las cuentas nuevas pueden evaluar pacientes y ver el impacto. Entrenar el modelo y ver el clúster requiere rol de
            administrador. La sesión dura una hora.
          </p>
        </form>
      </section>
    </div>
  )
}
