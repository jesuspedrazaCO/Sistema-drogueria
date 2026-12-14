import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Download, FolderDown, HardDriveDownload, RotateCcw, Upload } from 'lucide-react';
import { api, downloadFile, errorMessage } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDateTime } from '../../lib/format.js';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';

const CONFIRM_WORD = 'RESTAURAR';
const KIND = { auto: ['Automática', 'ok'], manual: ['Manual', 'brand'], 'pre-restore': ['Antes de restaurar', 'warn'] };
const formatSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Copias de seguridad: descargar todo, guardar en la carpeta del equipo y restaurar.
export function BackupsCard() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { clearSession } = useAuth();
  const fileInput = useRef(null);
  const [target, setTarget] = useState(null); // { file } | { name } : lo que se va a restaurar
  const [word, setWord] = useState('');
  const [downloading, setDownloading] = useState(false);

  const { data } = useQuery({ queryKey: ['backups'], queryFn: () => api.get('/backups') });
  const info = data?.data;
  const lastAuto = info?.items.find((i) => i.kind === 'auto');

  const saveNow = useMutation({
    mutationFn: () => api.post('/backups/save'),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['backups'] }); toast.success('Copia guardada en la carpeta de respaldos'); },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const restore = useMutation({
    mutationFn: () => (target.file
      ? api.upload(`/backups/restore?confirm=${CONFIRM_WORD}`, target.file)
      : api.post(`/backups/restore/${encodeURIComponent(target.name)}?confirm=${CONFIRM_WORD}`)),
    onSuccess: () => {
      toast.success('Copia restaurada. Inicia sesión de nuevo.');
      setTarget(null);
      clearSession(); // las sesiones se borran al restaurar: vuelve al login
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const download = async (path, filename) => {
    setDownloading(true);
    try {
      await downloadFile(path, filename);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  const pickFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) { setWord(''); setTarget({ file }); }
  };
  const closeRestore = () => { if (!restore.isPending) setTarget(null); };

  return (
    <Card>
      <CardHeader title="Copias de seguridad" subtitle="Protege tu información: guarda una copia de todo (productos, ventas, compras, gastos y usuarios)." />

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => download('/backups/export', `respaldo-drogueria-${new Date().toISOString().slice(0, 10)}.json.gz`)} loading={downloading}>
          <Download className="h-4 w-4" aria-hidden /> Descargar copia
        </Button>
        {info?.localEnabled && (
          <Button variant="secondary" onClick={() => saveNow.mutate()} loading={saveNow.isPending}>
            <HardDriveDownload className="h-4 w-4" aria-hidden /> Guardar copia ahora
          </Button>
        )}
        <Button variant="secondary" onClick={() => fileInput.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden /> Restaurar desde archivo
        </Button>
        <input ref={fileInput} type="file" accept=".gz,application/gzip" className="hidden" onChange={pickFile} />
      </div>

      {info?.localEnabled ? (
        <div className="mt-5">
          <p className="flex items-start gap-2 text-sm text-ink-mute">
            <FolderDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>Se guarda una copia automática cada día en <code className="break-all rounded bg-black/5 px-1.5 py-0.5 text-xs text-ink-soft">{info.dir}</code>. {lastAuto ? `Última: ${formatDateTime(lastAuto.createdAt)}.` : 'Aún no hay copias automáticas.'} <strong className="font-medium text-ink-soft">Copia esa carpeta a una memoria USB o a la nube de vez en cuando</strong>: si el computador se daña, esas copias se salvan.</span>
          </p>
          {info.items.length > 0 && (
            <ul className="mt-3 divide-y rounded-xl border">
              {info.items.slice(0, 8).map((item) => (
                <li key={item.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <DatabaseBackup className="h-4 w-4 shrink-0 text-ink-mute" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{formatDateTime(item.createdAt)}</p>
                    <p className="text-xs text-ink-mute">{formatSize(item.size)}</p>
                  </div>
                  <Badge tone={KIND[item.kind][1]}>{KIND[item.kind][0]}</Badge>
                  <button type="button" onClick={() => download(`/backups/files/${encodeURIComponent(item.name)}`, item.name)} className="rounded-full p-2 text-ink-mute hover:bg-black/5 hover:text-ink" title="Descargar" aria-label={`Descargar copia del ${formatDateTime(item.createdAt)}`}><Download className="h-4 w-4" /></button>
                  <button type="button" onClick={() => { setWord(''); setTarget({ name: item.name, createdAt: item.createdAt }); }} className="rounded-full p-2 text-ink-mute hover:bg-black/5 hover:text-ink" title="Restaurar esta copia" aria-label={`Restaurar la copia del ${formatDateTime(item.createdAt)}`}><RotateCcw className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="mt-4 text-sm text-ink-mute">Descarga una copia con frecuencia y guárdala en un lugar seguro (otro computador, USB o la nube).</p>
      )}

      <Modal
        open={Boolean(target)}
        onClose={closeRestore}
        title="Restaurar copia de seguridad"
        description={target?.file ? target.file.name : target?.name ? `Copia del ${formatDateTime(target.createdAt)}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={closeRestore} disabled={restore.isPending}>Cancelar</Button>
            <Button variant="danger" onClick={() => restore.mutate()} loading={restore.isPending} disabled={word !== CONFIRM_WORD}>Restaurar y reemplazar todo</Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">Esto <strong>reemplaza todos los datos actuales</strong> por los de la copia: lo que se haya registrado después de esa copia se perderá. Todos los usuarios tendrán que iniciar sesión de nuevo.{info?.localEnabled ? ' Antes de reemplazar, el sistema guarda una copia del estado actual.' : ' Descarga una copia del estado actual antes de continuar.'}</p>
          <Input label={`Escribe ${CONFIRM_WORD} para confirmar`} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" data-autofocus />
        </div>
      </Modal>
    </Card>
  );
}
