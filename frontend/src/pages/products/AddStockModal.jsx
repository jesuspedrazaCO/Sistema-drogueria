import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../lib/api.js';
import { formatCOP } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { normalizeExpiration, stockItem } from './stockEntry.js';

// Ingreso rápido: llegó mercancía de un producto que ya existe. Sin proveedor ni factura.
export function AddStockModal({ product, onClose }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState('');
  const [expiration, setExpiration] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (product) {
      setQuantity('');
      setExpiration('');
      setBatchNumber('');
      setUnitCost(product.costPrice !== undefined ? String(product.costPrice) : '');
      setError('');
    }
  }, [product]);

  const perPack = product?.unitsPerPack ?? 1;
  const unitName = perPack > 1 ? 'cajas' : 'unidades';
  const needsExpiry = Boolean(product?.trackBatches);
  const expirationOk = !needsExpiry || Boolean(normalizeExpiration(expiration));
  const ready = Number(quantity) >= 1 && Number.isInteger(Number(quantity)) && expirationOk;

  const save = useMutation({
    mutationFn: (body) => api.post('/inventory/initial-stock', body),
    onSuccess: () => {
      for (const key of ['products', 'product', 'batches', 'alerts', 'dashboard']) queryClient.invalidateQueries({ queryKey: [key] });
      toast.success(`Se agregaron ${quantity} ${unitName} a ${product.name}`);
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (event) => {
    event.preventDefault();
    setError('');
    save.mutate({
      note: 'Ingreso de mercancía',
      items: [stockItem({ product, quantity, batchNumber, expiration, unitCost: product.costPrice !== undefined ? unitCost : undefined })],
    });
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title="Agregar existencias"
      description={product?.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="add-stock-form" loading={save.isPending} disabled={!ready}>Agregar al inventario</Button>
        </>
      }
    >
      <form id="add-stock-form" onSubmit={submit} className="space-y-4" noValidate>
        {error && <p role="alert" className="rounded-xl bg-bad-bg px-4 py-3 text-sm text-bad">{error}</p>}
        <Input label={`¿Cuántas ${unitName} llegaron?`} data-autofocus inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))} required />
        {needsExpiry && (
          <>
            <Input label="Fecha de vencimiento (mes y año)" placeholder="05/2028" hint="Escríbela como 05/2028 o 2028-05" value={expiration} onChange={(e) => setExpiration(e.target.value)} error={expiration && !expirationOk ? 'No entiendo esa fecha. Ejemplo: 05/2028' : undefined} required />
            <Input label="Número de lote (opcional)" hint="Si lo dejas vacío, el sistema le pone uno según el vencimiento." value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} />
          </>
        )}
        {product?.costPrice !== undefined && (
          <Input label={perPack > 1 ? 'Costo por caja (sin IVA)' : 'Costo por unidad (sin IVA)'} hint={`Último costo: ${formatCOP(product.costPrice)}`} inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
        )}
      </form>
    </Modal>
  );
}
