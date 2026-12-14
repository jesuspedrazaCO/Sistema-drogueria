import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api.js';
import { fieldErrors } from '../lib/forms.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useDocumentTitle } from '../hooks.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { FullScreenLoader } from '../components/RouteGuards.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';

// Primer uso de la instalación de escritorio: crea el negocio y el administrador.
// El servidor solo lo permite mientras no exista ningún usuario.
export default function Setup() {
  useDocumentTitle('Configuración inicial');
  const { login } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ['setup-status'], queryFn: () => api.get('/setup/status', { auth: false }), retry: 0, staleTime: 0 });
  const [form, setForm] = useState({ businessName: '', name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const mismatch = form.confirm && form.password !== form.confirm;
  const ready = form.businessName.trim().length >= 2 && form.name.trim().length >= 2 && form.email.trim() && form.password.length >= 8 && form.password === form.confirm;

  if (isLoading) return <FullScreenLoader />;
  if (!data?.data?.needsSetup && !saving) return <Navigate to="/login" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setErrors({});
    setSaving(true);
    try {
      const email = form.email.trim();
      await api.post('/setup/admin', { businessName: form.businessName.trim(), name: form.name.trim(), email, password: form.password }, { auth: false });
      await login(email, form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Bienvenido" subtitle="Vamos a dejar todo listo. Crea el negocio y la cuenta del administrador.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{error}</p>}
        <Input label="Nombre de la droguería" autoFocus value={form.businessName} onChange={update('businessName')} error={errors.businessName} />
        <Input label="Tu nombre" autoComplete="name" value={form.name} onChange={update('name')} error={errors.name} />
        <Input label="Correo (será tu usuario)" type="email" autoComplete="username" inputMode="email" value={form.email} onChange={update('email')} error={errors.email} />
        <Input label="Contraseña" type="password" autoComplete="new-password" hint="Mínimo 8 caracteres, con mayúscula, minúscula y número." value={form.password} onChange={update('password')} error={errors.password} />
        <Input label="Repite la contraseña" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} error={mismatch ? 'Las contraseñas no coinciden' : undefined} />
        <Button type="submit" size="lg" className="w-full" loading={saving} disabled={!ready}>Empezar</Button>
      </form>
    </AuthShell>
  );
}
