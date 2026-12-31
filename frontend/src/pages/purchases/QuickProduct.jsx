import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../lib/api.js';
import { toNumber } from '../../lib/forms.js';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { Button } from '../../components/ui/Button.jsx';

const EMPTY = { name: '', salePrice: '' };

export function QuickProduct({ onCreated }) {
  const [area, setArea] = useState('drogueria');
  const [form, setForm] = useState(EMPTY);
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: () => api.post('/products', { area, name: form.name.trim(), salePrice: toNumber(form.salePrice) }),
    onSuccess: (res) => {
      client.invalidateQueries({ queryKey: ['products'] });
      onCreated(res.data.product ?? res.data);
      setForm(EMPTY);
    },
  });
  const ready = form.name.trim().length >= 2 && toNumber(form.salePrice) > 0 && !create.isPending;
  const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (ready) create.mutate(); } };

  return (
    <div className="mt-3 grid items-end gap-3 rounded-2xl bg-black/[0.03] p-4 sm:grid-cols-4">
      <Select label="Producto nuevo para" value={area} onChange={(e) => setArea(e.target.value)}>
        <option value="drogueria">Droguería</option>
        <option value="ferreteria">Ferretería</option>
      </Select>
      <Input label="Nombre" value={form.name} onKeyDown={onEnter} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <Input label="Precio de venta" inputMode="decimal" value={form.salePrice} onKeyDown={onEnter} onChange={(e) => setForm({ ...form, salePrice: e.target.value })} />
      <Button disabled={!ready} loading={create.isPending} onClick={() => create.mutate()}>Crear y agregar</Button>
      {create.error && <p role="alert" className="text-sm text-bad sm:col-span-4">{errorMessage(create.error)}</p>}
    </div>
  );
}
