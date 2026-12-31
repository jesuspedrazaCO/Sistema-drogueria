import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../lib/api.js';
import { fieldErrors } from '../../lib/forms.js';
import { formatCOP } from '../../lib/format.js';
import { AREAS, IVA_OPTIONS, STORAGE } from '../../lib/labels.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { normalizeExpiration, stockItem } from './stockEntry.js';
import { useScanner } from '../../lib/barcode.js';

const EMPTY = {
  area: 'drogueria', name: '', sku: '', barcode: '', brand: '', category: '', presentation: '', unit: '',
  activeIngredient: '', concentration: '', pharmaceuticalForm: '', invimaRegistry: '',
  requiresPrescription: false, isControlled: false, storageCondition: 'ambient',
  costPrice: '', salePrice: '', ivaRate: 0, minStock: '0', maxStock: '', location: '',
  unitsPerPack: '1', sellLoose: false, unitSalePrice: '',
  initialQty: '', initialExpiration: '', initialBatch: '',
};
const TEXT = ['name', 'sku', 'barcode', 'brand', 'category', 'presentation', 'unit', 'activeIngredient', 'concentration', 'pharmaceuticalForm', 'invimaRegistry', 'location'];

const fromProduct = (product) => ({
  ...EMPTY,
  ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, product[key] ?? EMPTY[key]])),
  costPrice: String(product.costPrice ?? ''),
  salePrice: String(product.salePrice ?? ''),
  minStock: String(product.minStock ?? 0),
  maxStock: product.maxStock ? String(product.maxStock) : '',
  unitsPerPack: String(product.unitsPerPack ?? 1),
  sellLoose: Boolean(product.sellLoose),
  unitSalePrice: product.unitSalePrice ? String(product.unitSalePrice) : '',
});

export function Check({ label, hint, checked, onChange, disabled }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl bg-black/[0.03] px-4 py-3 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 rounded accent-[rgb(var(--brand-600))]" />
      <span>
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {hint && <span className="block text-sm text-ink-mute">{hint}</span>}
      </span>
    </label>
  );
}

export function ProductForm({ open, product, onClose }) {
  const editing = Boolean(product);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');

  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: () => api.get('/products/categories'), enabled: open, staleTime: 5 * 60 * 1000 });

  useEffect(() => {
    if (open) {
      setForm(product ? fromProduct(product) : EMPTY);
      setErrors({});
      setFormError('');
    }
  }, [open, product]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const setValue = (field) => (value) => setForm((current) => ({ ...current, [field]: value }));
  // Escanear con el formulario abierto llena el código de barras (sin guardar el formulario)
  useScanner(setValue('barcode'), open);
  const isPharmacy = form.area === 'drogueria';
  const perPack = isPharmacy ? Math.max(1, Math.floor(Number(form.unitsPerPack) || 1)) : 1;
  const salePriceNumber = Number(form.salePrice) || 0;
  // Sugerencia: precio de la caja entre sus unidades, subido a la siguiente centena de $50
  const suggestedUnitPrice = perPack > 1 && salePriceNumber > 0 ? Math.ceil(salePriceNumber / perPack / 50) * 50 : 0;
  const needsExpiry = form.area === 'drogueria';
  const hasInitial = !editing && Number(form.initialQty) >= 1;
  const initialInvalid = hasInitial && needsExpiry && !normalizeExpiration(form.initialExpiration);
  const stockLocked = editing && product.stock > 0; // con existencias no se puede cambiar el tamaño de la caja

  const save = useMutation({
    mutationFn: async (body) => {
      if (editing) return api.patch(`/products/${product.id}`, body);
      const created = await api.post('/products', body);
      // Si ya llegó mercancía, se carga el stock en el mismo paso
      if (hasInitial) {
        try {
          const item = stockItem({ product: created.data.product, quantity: form.initialQty, batchNumber: form.initialBatch, expiration: form.initialExpiration, unitCost: body.costPrice });
          await api.post('/inventory/initial-stock', { note: 'Ingreso de mercancía', items: [item] });
        } catch (err) {
          err.productCreated = true;
          throw err;
        }
      }
      return created;
    },
    onSuccess: () => {
      for (const key of ['products', 'product', 'categories', 'batches', 'alerts', 'dashboard']) queryClient.invalidateQueries({ queryKey: [key] });
      toast.success(editing ? 'Producto actualizado' : hasInitial ? 'Producto creado y existencias agregadas' : 'Producto creado');
      onClose();
    },
    onError: (err) => {
      for (const key of ['products', 'categories']) queryClient.invalidateQueries({ queryKey: [key] });
      if (err.productCreated) {
        toast.error(`El producto se creó, pero no se pudo agregar el stock: ${errorMessage(err)}. Ábrelo y usa "Agregar existencias".`);
        onClose();
        return;
      }
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    },
  });

  const submit = (event) => {
    event.preventDefault();
    setErrors({});
    setFormError('');
    const body = {
      salePrice: Number(form.salePrice),
      costPrice: Number(form.costPrice || 0),
      ivaRate: Number(form.ivaRate),
      minStock: Number(form.minStock || 0),
      storageCondition: form.storageCondition,
    };
    if (form.maxStock !== '') body.maxStock = Number(form.maxStock);
    for (const key of TEXT) {
      const value = form[key].trim();
      // Al crear, los vacíos no se envían; al editar se envían para poder borrar un dato
      if (value || editing) body[key] = value;
    }
    if (isPharmacy) {
      body.requiresPrescription = form.requiresPrescription;
      body.isControlled = form.isControlled;
      if (!stockLocked) body.unitsPerPack = perPack;
      body.sellLoose = perPack > 1 && form.sellLoose;
      if (body.sellLoose) body.unitSalePrice = Number(form.unitSalePrice);
    }
    if (!editing) body.area = form.area;
    save.mutate(body);
  };

  const err = (field) => errors[field];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? 'Editar producto' : 'Nuevo producto'}
      description={editing ? undefined : 'Si ya tienes la mercancía, baja hasta el final y escribe cuántas llegaron.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="product-form" loading={save.isPending} disabled={!form.name.trim() || !form.salePrice || (perPack > 1 && form.sellLoose && !(Number(form.unitSalePrice) > 0)) || initialInvalid}>
            {editing ? 'Guardar cambios' : hasInitial ? 'Crear y agregar existencias' : 'Crear producto'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} className="space-y-4" noValidate>
        {formError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{formError}</p>}

        {!editing && (
          <Select label="Área" value={form.area} onChange={set('area')}>
            {Object.entries(AREAS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        )}
        <Input label="Nombre" data-autofocus value={form.name} onChange={set('name')} error={err('name')} required />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Código de barras" value={form.barcode} onChange={set('barcode')} error={err('barcode')} inputMode="numeric" />
          <Input label="SKU / referencia" value={form.sku} onChange={set('sku')} error={err('sku')} />
          <Input label="Marca" value={form.brand} onChange={set('brand')} error={err('brand')} />
          <div>
            <Input label="Categoría" list="categorias" value={form.category} onChange={set('category')} error={err('category')} />
            <datalist id="categorias">{(categories?.data.categories ?? []).map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <Input label="Presentación" placeholder="Caja x 20 tabletas" value={form.presentation} onChange={set('presentation')} error={err('presentation')} />
          <Input label="Unidad" placeholder="caja, frasco, metro…" value={form.unit} onChange={set('unit')} error={err('unit')} />
        </div>

        {isPharmacy && (
          <fieldset className="space-y-4 rounded-2xl bg-black/[0.03] p-4">
            <legend className="px-1 text-sm font-semibold text-ink-soft">Datos farmacéuticos</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Principio activo" value={form.activeIngredient} onChange={set('activeIngredient')} error={err('activeIngredient')} />
              <Input label="Concentración" placeholder="500 mg" value={form.concentration} onChange={set('concentration')} error={err('concentration')} />
              <Input label="Forma farmacéutica" placeholder="Tableta" value={form.pharmaceuticalForm} onChange={set('pharmaceuticalForm')} error={err('pharmaceuticalForm')} />
              <Input label="Registro INVIMA" value={form.invimaRegistry} onChange={set('invimaRegistry')} error={err('invimaRegistry')} />
              <Select label="Almacenamiento" value={form.storageCondition} onChange={set('storageCondition')}>
                {Object.entries(STORAGE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
 <Check label="Requiere fórmula médica" hint="Al vender se pueden registrar los datos de la fórmula (opcional). En control especial son obligatorios." checked={form.requiresPrescription || form.isControlled} disabled={form.isControlled} onChange={setValue('requiresPrescription')} />
            <Check label="Medicamento de control especial" hint="Solo lo puede vender el regente o el administrador." checked={form.isControlled} onChange={setValue('isControlled')} />
          </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Precio de venta" hint="Con IVA incluido" inputMode="decimal" value={form.salePrice} onChange={set('salePrice')} error={err('salePrice')} required />
          <Input label="Costo" hint="Sin IVA" inputMode="decimal" value={form.costPrice} onChange={set('costPrice')} error={err('costPrice')} />
          <Select label="IVA" value={form.ivaRate} onChange={set('ivaRate')} error={err('ivaRate')}>
            {IVA_OPTIONS.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
          </Select>
          <Input label={perPack > 1 ? 'Stock mínimo (unidades)' : 'Stock mínimo'} hint="Avisa cuando llegue a esta cantidad" inputMode="numeric" value={form.minStock} onChange={set('minStock')} error={err('minStock')} />
          <Input label={perPack > 1 ? 'Stock máximo (unidades)' : 'Stock máximo'} inputMode="numeric" value={form.maxStock} onChange={set('maxStock')} error={err('maxStock')} />
          <Input label="Ubicación" placeholder="Estante A2" value={form.location} onChange={set('location')} error={err('location')} />
        </div>

        {isPharmacy && (
          <fieldset className="space-y-4 rounded-2xl bg-black/[0.03] p-4">
            <legend className="px-1 text-sm font-semibold text-ink-soft">Venta por unidad suelta</legend>
            <Input
              label="Unidades por caja"
              hint={stockLocked ? 'No se puede cambiar mientras haya existencias.' : 'Cuántas tabletas, cápsulas, etc. trae una caja. Déjalo en 1 si no se fracciona.'}
              inputMode="numeric"
              value={form.unitsPerPack}
              onChange={(e) => setForm((current) => ({ ...current, unitsPerPack: e.target.value.replace(/\D/g, '') }))}
              error={err('unitsPerPack')}
              disabled={stockLocked}
            />
            {perPack > 1 && (
              <>
                <p className="text-sm text-ink-mute">El precio de venta y el costo de arriba son por <strong>caja</strong>. El stock se lleva en unidades.</p>
                <Check label="Permitir vender por unidad suelta" hint="Por ejemplo, 2 tabletas en lugar de una caja completa." checked={form.sellLoose} onChange={(checked) => setForm((current) => ({ ...current, sellLoose: checked, unitSalePrice: checked && !current.unitSalePrice && suggestedUnitPrice ? String(suggestedUnitPrice) : current.unitSalePrice }))} />
                {form.sellLoose && (
                  <Input label="Precio de cada unidad" hint={suggestedUnitPrice ? `Con IVA incluido. Sugerido: ${formatCOP(suggestedUnitPrice)}` : 'Con IVA incluido'} inputMode="decimal" value={form.unitSalePrice} onChange={set('unitSalePrice')} error={err('unitSalePrice')} />
                )}
              </>
            )}
          </fieldset>
        )}
        {!editing && (
          <fieldset className="space-y-4 rounded-2xl bg-brand-50/60 p-4 ring-1 ring-brand-500/20">
            <legend className="px-1 text-sm font-semibold text-ink-soft">¿Ya tienes la mercancía? (opcional)</legend>
            <p className="text-sm text-ink-mute">Escribe cuántas llegaron y quedan listas para vender. Si aún no, déjalo vacío.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label={perPack > 1 ? 'Cantidad (cajas)' : 'Cantidad'} inputMode="numeric" value={form.initialQty} onChange={(e) => setForm((c) => ({ ...c, initialQty: e.target.value.replace(/\D/g, '') }))} />
              {needsExpiry && <Input label="Vence (mes/año)" placeholder="05/2028" value={form.initialExpiration} onChange={set('initialExpiration')} error={hasInitial && form.initialExpiration && initialInvalid ? 'Ejemplo: 05/2028' : undefined} />}
              {needsExpiry && <Input label="Lote (opcional)" value={form.initialBatch} onChange={set('initialBatch')} />}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
