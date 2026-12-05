import { useState } from 'react'

export const PASSWORD_RULES = [
  { id: 'len', label: 'Al menos 10 caracteres', test: (p: string) => p.length >= 10 },
  { id: 'low', label: 'Una letra minúscula', test: (p: string) => /[a-z]/.test(p) },
  { id: 'up', label: 'Una letra mayúscula', test: (p: string) => /[A-Z]/.test(p) },
  { id: 'num', label: 'Un número', test: (p: string) => /[0-9]/.test(p) },
  { id: 'sym', label: 'Un símbolo (por ejemplo ! ? # $ %)', test: (p: string) => /[^A-Za-z0-9]/.test(p) },
]

export const passwordIsStrong = (p: string) => PASSWORD_RULES.every((r) => r.test(p))

// Campo de contraseña con botón para mostrar/ocultar y, al crear una cuenta, lista de requisitos.
export default function PasswordField(props: {
  id: string; label: string; value: string; onChange: (v: string) => void
  autoComplete: 'new-password' | 'current-password'; showRules?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <>
      <label htmlFor={props.id}>{props.label}</label>
      <div className="pw">
        <input id={props.id} type={show ? 'text' : 'password'} autoComplete={props.autoComplete} required
          value={props.value} onChange={(e) => props.onChange(e.target.value)} />
        <button type="button" className="link pwbtn" aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
      {props.showRules && (
        <ul className="rules" aria-live="polite">
          {PASSWORD_RULES.map((r) => {
            const ok = r.test(props.value)
            return <li key={r.id} className={ok ? 'met' : ''}>{ok ? '✓' : '○'} {r.label}</li>
          })}
        </ul>
      )}
    </>
  )
}
