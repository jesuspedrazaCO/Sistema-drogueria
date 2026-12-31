import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api.js';
import { toNumber } from '../../lib/forms.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { normalizeExpiration, stockItem } from './stockEntry.js';

let nextKey = 0;
const newRow = (area = 'drogueria') => ({ key: ++nextKey, area, name: '', costPrice: '', salePrice: '', qty: '', expiration: '', error: '' });
const input = 'h-10 min-w-0 rounded-lg bg-surface px-3 text-[15px] ring-1 ring-inset ring-black/10 focus:outline-none focus:ring-2 focus:ring-brand-500';

// Cada fila se guarda por separado: si una falla, las demás quedan guardadas y la fallida se corrige aquí.
export function BulkProducts({ onClose }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() => [newRow(), newRow(), newRow()]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const edit = (key, patch) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch, error: '' } : r)));
  const filled = rows.filter((r) => r.name.trim());

  const validate = (r) => {
    if (r.name.trim().length < 2) return 'El nombre es muy corto';
    if (!(toNumber(r.salePrice) > 0)) return 'Falta el precio de venta';
    if (Number(r.qty) > 0 && r.area === 'drogueria' && !normalizeExpiration(r.expiration)) return 'Escribe el vencimiento, ejemplo: 05/2028';
    return '';
  };

  const save = async () => {
    setMessage('');
    const checked = rows.map((r) => (r.name.trim() ? { ...r, error: validate(r) } : r));
    setRows(checked);
    if (checked.some((r) => r.error)) return;
    setSaving(true);
    const failed = [];
    const noStock = [];
    let saved = 0;
    for (const r of filled) {
      try {
        const body = { area: r.area, name: r.name.trim(), salePrice: toNumber(r.salePrice) };
        const cost = toNumber(r.costPrice);
        if (cost !== undefined) body.costPrice = cost;
        const { data } = await api.post('/products', body);
        saved += 1;
        if (Number(r.qty) > 0) {
          try {
            const item = stockItem({ product: data.product, quantity: r.qty, expiration: r.expiration, unitCost: cost });
            await api.post('/inventory/initial-stock', { note: 'Ingreso de mercancía', items: [item] });
          } catch (err) {
            noStock.push(`${r.name.trim()} (${errorMessage(err)})`);
          }
        }
      } catch (err) {
        failed.push({ ...r, error: errorMessage(err) });
      }
    }
    setSaving(false);
    for (const key of ['products', 'dashboard', 'alerts']) queryClient.invalidateQueries({ queryKey: [key] });
    if (!failed.length && !noStock.length) return onClose();
    setRows(failed.length ? failed : [newRow()]);
    setMessage([`Guardados: ${saved}.`, failed.length && `Sin guardar: ${failed.length}.`, noStock.length && `Creados sin existencias (no los repitas, agrégales stock desde el producto): ${noStock.join(', ')}`].filter(Boolean).join(' '));
  };

  return (
    <Modal open onClose={saving ? () => {} : onClose} size="lg" title="Agregar varios productos" description="Elige el área de cada fila. Las filas sin nombre se ignoran."
      footer={<Button loading={saving} disabled={!filled.length} onClick={save}>Guardar {filled.length || ''} productos</Button>}>
      {message && <p role="alert" className="mb-3 rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{message}</p>}
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-2 gap-2 border-b pb-4 sm:grid-cols-4">
            <select aria-label="Área" value={r.area} onChange={(e) => edit(r.key, { area: e.target.value })} className={input}>
              <option value="drogueria">Droguería</option>
              <option value="ferreteria">Ferretería</option>
            </select>
            <input aria-label="Nombre" placeholder="Nombre" value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} className={`${input} sm:col-span-2`} />
            <button type="button" aria-label="Quitar fila" disabled={saving || rows.length === 1} onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} className="justify-self-end p-2 text-ink-mute disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
            <input aria-label="Costo" placeholder="Costo" inputMode="numeric" value={r.costPrice} onChange={(e) => edit(r.key, { costPrice: e.target.value })} className={input} />
            <input aria-label="Precio de venta" placeholder="Precio venta" inputMode="numeric" value={r.salePrice} onChange={(e) => edit(r.key, { salePrice: e.target.value })} className={input} />
            <input aria-label="Cantidad" placeholder="Cantidad" inputMode="numeric" value={r.qty} onChange={(e) => edit(r.key, { qty: e.target.value.replace(/\D/g, '') })} className={input} />
            {r.area === 'drogueria' && <input aria-label="Vencimiento" placeholder="Vence 05/2028" value={r.expiration} onChange={(e) => edit(r.key, { expiration: e.target.value })} className={input} />}
            {r.error && <p role="alert" className="col-span-full text-sm text-bad">{r.error}</p>}
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" className="mt-3" disabled={saving} onClick={() => setRows((list) => [...list, newRow(list.at(-1).area)])}><Plus className="h-4 w-4" aria-hidden /> Otra fila</Button>
    </Modal>
  );
}
