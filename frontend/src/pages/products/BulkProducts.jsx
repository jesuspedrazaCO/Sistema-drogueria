import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api.js';
import { findByBarcode, useScanner } from '../../lib/barcode.js';
import { AREAS, IVA_OPTIONS, STORAGE } from '../../lib/labels.js';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Check } from './ProductForm.jsx';
import { formatCOP } from '../../lib/format.js';
import { toNumber } from '../../lib/forms.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { normalizeExpiration, stockItem } from './stockEntry.js';

let nextKey = 0;
const TEXT = ['barcode', 'name', 'presentation', 'sku', 'brand', 'category', 'unit', 'location'];
const PHARMA = ['activeIngredient', 'concentration', 'pharmaceuticalForm', 'invimaRegistry'];
const newRow = (area = 'drogueria') => ({
  key: ++nextKey, area, ...Object.fromEntries([...TEXT, ...PHARMA].map((k) => [k, ''])),
  costPrice: '', salePrice: '', qty: '', expiration: '', batch: '', ivaRate: 0, minStock: '0', maxStock: '',
  unitsPerPack: '1', sellLoose: false, unitSalePrice: '', storageCondition: 'ambient', requiresPrescription: false, isControlled: false, error: '',
});
const perPackOf = (r) => (r.area === 'drogueria' ? Math.max(1, Number(r.unitsPerPack) || 1) : 1);

// Los mismos datos que envía el formulario de un solo producto
function toBody(r) {
  const pharmacy = r.area === 'drogueria';
  const body = { area: r.area, salePrice: toNumber(r.salePrice), ivaRate: Number(r.ivaRate), minStock: Number(r.minStock || 0), storageCondition: r.storageCondition };
  for (const key of pharmacy ? [...TEXT, ...PHARMA] : TEXT) if (r[key].trim()) body[key] = r[key].trim();
  const cost = toNumber(r.costPrice);
  if (cost !== undefined) body.costPrice = cost;
  if (r.maxStock !== '') body.maxStock = Number(r.maxStock);
  if (pharmacy) {
    Object.assign(body, { requiresPrescription: r.requiresPrescription, isControlled: r.isControlled, unitsPerPack: perPackOf(r), sellLoose: perPackOf(r) > 1 && r.sellLoose });
    if (body.sellLoose) body.unitSalePrice = toNumber(r.unitSalePrice);
  }
  return body;
}

// Cada fila se guarda por separado: si una falla, las demás quedan guardadas y la fallida se corrige aquí.
export function BulkProducts({ onClose }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() => [newRow(), newRow(), newRow()]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const edit = (key, patch) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch, error: '' } : r)));
  const filled = rows.filter((r) => r.name.trim() || r.barcode.trim());
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // Cada lectura llena el código de una fila y deja el cursor listo para escribir el nombre
  const onScan = async (code) => {
    if (saving) return;
    const focused = document.activeElement?.closest('[data-row]')?.dataset.row;
    setMessage('');
    try {
      const { match } = await findByBarcode(code);
      if (match) return setMessage(`Ese código ya está registrado: ${match.name}, ${formatCOP(match.salePrice)}. Para sumar unidades, ábrelo y usa "Agregar existencias".`);
    } catch (err) {
      return setMessage(errorMessage(err));
    }
    const list = rowsRef.current;
    if (list.some((r) => r.barcode === code)) return setMessage(`El código ${code} ya está en la lista.`);
    const target = list.find((r) => String(r.key) === focused && !r.barcode) ?? list.find((r) => !r.barcode);
    const row = target ?? newRow(list.at(-1).area);
    const next = target ? list.map((r) => (r === target ? { ...r, barcode: code, error: '' } : r)) : [...list, { ...row, barcode: code }];
    rowsRef.current = next;
    setRows(next);
    setTimeout(() => document.querySelector(`[data-row="${row.key}"] [data-field="${row.name ? 'price' : 'name'}"]`)?.focus());
  };
  useScanner(onScan);

  const validate = (r) => {
    if (r.name.trim().length < 2) return 'El nombre es muy corto';
    if (!(toNumber(r.salePrice) > 0)) return 'Falta el precio de venta';
    if (Number(r.qty) > 0 && r.area === 'drogueria' && !normalizeExpiration(r.expiration)) return 'Escribe el vencimiento, ejemplo: 05/2028';
    if (perPackOf(r) > 1 && r.sellLoose && !(toNumber(r.unitSalePrice) > 0)) return 'Falta el precio de cada unidad';
    return '';
  };

  const save = async () => {
    setMessage('');
    const checked = rows.map((r) => (r.name.trim() || r.barcode.trim() ? { ...r, error: validate(r) } : r));
    setRows(checked);
    if (checked.some((r) => r.error)) return;
    setSaving(true);
    const failed = [];
    const noStock = [];
    let saved = 0;
    for (const r of filled) {
      try {
        const body = toBody(r);
        const cost = body.costPrice;
        const { data } = await api.post('/products', body);
        saved += 1;
        if (Number(r.qty) > 0) {
          try {
            const item = stockItem({ product: data.product, quantity: r.qty, batchNumber: r.batch, expiration: r.expiration, unitCost: cost });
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
    <Modal open onClose={saving ? () => {} : onClose} size="lg" title="Agregar varios productos" description="Elige el área de cada fila. Puedes escanear los códigos con el lector. Las filas vacías se ignoran."
      footer={<Button loading={saving} disabled={!filled.length} onClick={save}>Guardar {filled.length || ''} {filled.length === 1 ? 'producto' : 'productos'}</Button>}>
      {message && <p role="alert" className="mb-3 rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{message}</p>}
      <ul className="space-y-4">
        {rows.map((r, index) => {
          const pharmacy = r.area === 'drogueria';
          const perPack = perPackOf(r);
          const field = (name, label, props) => <Input label={label} value={r[name]} onChange={(e) => edit(r.key, { [name]: e.target.value })} {...props} />;
          const digits = (name, label, props) => field(name, label, { inputMode: 'numeric', onChange: (e) => edit(r.key, { [name]: e.target.value.replace(/\D/g, '') }), ...props });
          return (
            <li key={r.key} data-row={r.key} className="space-y-3 rounded-2xl p-4 ring-1 ring-black/10">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-ink">Producto {index + 1}</h3>
                <button type="button" aria-label="Quitar fila" disabled={saving || rows.length === 1} onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} className="p-2 text-ink-mute disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {field('barcode', 'Código de barras', { placeholder: 'Escanéalo' })}
                <Select label="Área" value={r.area} onChange={(e) => edit(r.key, { area: e.target.value })}>
                  {Object.entries(AREAS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                {field('name', 'Nombre', { 'data-field': 'name', placeholder: 'Acetaminofén 500 mg' })}
                {field('presentation', 'Presentación', { placeholder: 'Caja x 20 tabletas' })}
                {field('costPrice', perPack > 1 ? 'Costo por caja' : 'Costo', { inputMode: 'decimal' })}
                {field('salePrice', perPack > 1 ? 'Precio de venta por caja' : 'Precio de venta', { 'data-field': 'price', inputMode: 'decimal' })}
                {pharmacy && digits('unitsPerPack', 'Unidades por caja', { hint: 'Déjalo en 1 si no se vende suelto' })}
                {digits('qty', perPack > 1 ? 'Cantidad (cajas)' : 'Cantidad')}
                {pharmacy && field('expiration', 'Vence (mes/año)', { placeholder: '05/2028' })}
              </div>
              {perPack > 1 && (
                <>
                  <Check label="Permitir vender por unidad suelta" checked={r.sellLoose} onChange={(sellLoose) => edit(r.key, { sellLoose })} />
                  {r.sellLoose && field('unitSalePrice', 'Precio de cada unidad', { inputMode: 'decimal' })}
                </>
              )}
              <details>
                <summary className="cursor-pointer text-sm font-medium text-brand-600">Más datos (IVA, fórmula, marca, stock mínimo…)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Select label="IVA" value={r.ivaRate} onChange={(e) => edit(r.key, { ivaRate: e.target.value })}>
                    {IVA_OPTIONS.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                  </Select>
                  {field('brand', 'Marca')}
                  {field('category', 'Categoría')}
                  {field('unit', 'Unidad', { placeholder: 'caja, frasco, metro…' })}
                  {field('sku', 'SKU / referencia')}
                  {field('location', 'Ubicación', { placeholder: 'Estante A2' })}
                  {digits('minStock', perPack > 1 ? 'Stock mínimo (unidades)' : 'Stock mínimo')}
                  {digits('maxStock', perPack > 1 ? 'Stock máximo (unidades)' : 'Stock máximo')}
                  {pharmacy && (
                    <>
                      {field('activeIngredient', 'Principio activo')}
                      {field('concentration', 'Concentración', { placeholder: '500 mg' })}
                      {field('pharmaceuticalForm', 'Forma farmacéutica', { placeholder: 'Tableta' })}
                      {field('invimaRegistry', 'Registro INVIMA')}
                      <Select label="Almacenamiento" value={r.storageCondition} onChange={(e) => edit(r.key, { storageCondition: e.target.value })}>
                        {Object.entries(STORAGE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Select>
                      {field('batch', 'Lote (opcional)')}
                      <Check label="Requiere fórmula médica" checked={r.requiresPrescription || r.isControlled} disabled={r.isControlled} onChange={(v) => edit(r.key, { requiresPrescription: v })} />
                      <Check label="Control especial" checked={r.isControlled} onChange={(v) => edit(r.key, { isControlled: v })} />
                    </>
                  )}
                </div>
              </details>
              {r.error && <p role="alert" className="text-sm text-bad">{r.error}</p>}
            </li>
          );
        })}
      </ul>
      <Button variant="secondary" size="sm" className="mt-3" disabled={saving} onClick={() => setRows((list) => [...list, newRow(list.at(-1).area)])}><Plus className="h-4 w-4" aria-hidden /> Otra fila</Button>
    </Modal>
  );
}
