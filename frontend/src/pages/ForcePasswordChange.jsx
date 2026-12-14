import { useState } from 'react';
import { api, errorMessage } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useDocumentTitle } from '../hooks.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';

// Se muestra en lugar de la app cuando el administrador restableció la contraseña del usuario:
// debe cambiar la temporal por una propia antes de seguir.
export function ForcePasswordChange() {
  useDocumentTitle('Crea tu contraseña');
  const { user, startSession, logout } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const mismatch = form.confirm && form.newPassword !== form.confirm;
  const canSubmit = form.currentPassword && form.newPassword.length >= 8 && form.newPassword === form.confirm;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { data } = await api.post('/auth/change-password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      startSession(data);
      toast.success('Contraseña actualizada');
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <AuthShell
      title="Crea tu contraseña"
      subtitle={`Hola ${user.name.split(' ')[0]}, el administrador te asignó una contraseña temporal. Cámbiala por una propia para continuar.`}
      footer={<button type="button" onClick={logout} className="font-medium text-brand-600 hover:text-brand-700">Cerrar sesión</button>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <p role="alert" className="rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{error}</p>}
        <Input label="Contraseña temporal" type="password" autoComplete="current-password" data-autofocus autoFocus value={form.currentPassword} onChange={update('currentPassword')} />
        <Input label="Nueva contraseña" type="password" autoComplete="new-password" hint="Mínimo 8 caracteres, con mayúscula, minúscula y número." value={form.newPassword} onChange={update('newPassword')} />
        <Input label="Repite la nueva contraseña" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} error={mismatch ? 'Las contraseñas no coinciden' : undefined} />
        <Button type="submit" size="lg" className="w-full" loading={saving} disabled={!canSubmit}>Guardar y continuar</Button>
      </form>
    </AuthShell>
  );
}
