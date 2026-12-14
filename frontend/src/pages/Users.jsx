import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Plus, Send, UserCog } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { api, errorMessage } from '../lib/api.js';
import { ROLES } from '../lib/permissions.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDateTime } from '../lib/format.js';
import { useDebounced, useDocumentTitle } from '../hooks.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { SearchInput } from '../components/ui/SearchInput.jsx';
import { Select } from '../components/ui/Select.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';
import { UserForm } from './users/UserForm.jsx';

export default function Users() {
  useDocumentTitle('Usuarios');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ open: false, user: null });
  const [resetFor, setResetFor] = useState(null); // usuario al que se le va a restablecer la contraseña
  const [temp, setTemp] = useState(null); // { name, email, password } mostrado una sola vez
  const [copied, setCopied] = useState(false);
  const debounced = useDebounced(search);

  const query = { page, limit: 20, search: debounced, role };
  const { data, isLoading, isError, error, isPlaceholderData } = useQuery({ queryKey: ['users', query], queryFn: () => api.get('/users', { query }), placeholderData: keepPreviousData });
  const result = data?.data;

  const resend = useMutation({
    mutationFn: (id) => api.post(`/users/${id}/resend-invite`),
    onSuccess: ({ data: out }) => (out?.emailSent === false ? toast.error('No se pudo enviar el correo. Revisa la configuración de correo del servidor.') : toast.success('Invitación reenviada')),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const reset = useMutation({
    mutationFn: (id) => api.post(`/users/${id}/reset-password`),
    onSuccess: ({ data: out }) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setTemp({ name: out.user.name, email: out.user.email, password: out.temporaryPassword });
      setResetFor(null);
      setCopied(false);
    },
    onError: (err) => { toast.error(errorMessage(err)); setResetFor(null); },
  });

  const copyTemp = async () => {
    try {
      await navigator.clipboard.writeText(temp.password);
      setCopied(true);
    } catch {
      toast.error('No se pudo copiar. Selecciónala y cópiala a mano.');
    }
  };

  return (
    <>
      <PageHeader title="Usuarios" subtitle="Quién puede entrar al sistema" actions={<Button onClick={() => setForm({ open: true, user: null })}><Plus className="h-4 w-4" aria-hidden /> Invitar</Button>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <SearchInput value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} onClear={() => setSearch('')} placeholder="Nombre o correo" label="Buscar usuarios" />
        <Select aria-label="Rol" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="min-w-44">
          <option value="">Todos los roles</option>
          {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>

      {isError && <p role="alert" className="mb-4 rounded-xl bg-bad-bg px-4 py-3 text-bad">{errorMessage(error)}</p>}

      <Card padded={false} className={isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
        {isLoading ? (
          <div className="space-y-3 p-5">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        ) : result?.items.length === 0 ? (
          <EmptyState icon={UserCog} title="No hay usuarios" description="Cambia la búsqueda o invita a alguien." />
        ) : (
          <ul className="divide-y">
            {result?.items.map((u) => (
              <li key={u.id} className="flex items-center gap-2 pr-3">
                <button type="button" onClick={() => setForm({ open: true, user: u })} className="flex min-w-0 flex-1 items-center gap-4 px-5 py-3.5 text-left transition hover:bg-black/[0.025]">
                  <Avatar name={u.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{u.name}</p>
                    <p className="truncate text-sm text-ink-mute">{u.email} · {u.lastLoginAt ? `último acceso ${formatDateTime(u.lastLoginAt)}` : 'aún no ha ingresado'}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone="brand">{ROLES[u.role]}</Badge>
                    {!u.isActive && <Badge tone="bad">Inactivo</Badge>}
                    {u.mustChangePassword && <Badge tone="warn">Contraseña temporal</Badge>}
                  </div>
                </button>
                {u.id !== me.id && (
                  <button type="button" onClick={() => setResetFor(u)} aria-label={`Restablecer contraseña de ${u.name}`} title="Restablecer contraseña" className="rounded-full p-2 text-ink-mute hover:bg-black/5 hover:text-ink">
                    <KeyRound className="h-[18px] w-[18px]" />
                  </button>
                )}
                {!u.lastLoginAt && u.isActive && (
                  <button type="button" onClick={() => resend.mutate(u.id)} disabled={resend.isPending} aria-label={`Reenviar invitación a ${u.name}`} title="Reenviar invitación" className="rounded-full p-2 text-ink-mute hover:bg-black/5 hover:text-ink disabled:opacity-50">
                    <Send className="h-[18px] w-[18px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Pagination page={result?.page ?? 1} pages={result?.pages} total={result?.total} onChange={setPage} />
      <Modal
        open={Boolean(resetFor)}
        onClose={() => setResetFor(null)}
        size="sm"
        title="Restablecer contraseña"
        description={resetFor ? `${resetFor.name} · ${resetFor.email}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetFor(null)}>Cancelar</Button>
            <Button onClick={() => reset.mutate(resetFor.id)} loading={reset.isPending}><KeyRound className="h-4 w-4" aria-hidden /> Generar contraseña</Button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">Se creará una contraseña temporal y se cerrarán todas sus sesiones. Tendrá que cambiarla al iniciar sesión.</p>
      </Modal>
      <Modal
        open={Boolean(temp)}
        onClose={() => setTemp(null)}
        size="sm"
        title="Contraseña temporal"
        description={temp ? `${temp.name} · ${temp.email}` : ''}
        footer={<Button onClick={() => setTemp(null)}>Listo</Button>}
      >
        {temp && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.04] px-4 py-3">
              <code className="select-all text-lg font-semibold tracking-wider text-ink">{temp.password}</code>
              <Button variant="secondary" size="sm" onClick={copyTemp}>{copied ? <><Check className="h-4 w-4" aria-hidden /> Copiada</> : <><Copy className="h-4 w-4" aria-hidden /> Copiar</>}</Button>
            </div>
            <p className="text-sm text-ink-mute">Entrégasela en persona. <strong className="font-medium text-ink">Solo se muestra ahora</strong>; si la pierdes, genera otra.</p>
          </div>
        )}
      </Modal>
      <UserForm open={form.open} user={form.user} onClose={() => setForm({ open: false, user: null })} onNoEmail={(created) => reset.mutate(created.id)} />
    </>
  );
}
