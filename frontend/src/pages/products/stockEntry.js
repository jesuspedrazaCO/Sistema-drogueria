// Ayudas compartidas para registrar mercancía que llega (ingreso rápido)

// Acepta "2028-05", "05/2028", "5-2028" o "2028-05-31" y devuelve "AAAA-MM" / "AAAA-MM-DD" (o '' si no se entiende)
export function normalizeExpiration(value) {
  const text = String(value ?? '').trim();
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(text)) return text;
  const match = text.match(/^(\d{1,2})[/-](\d{4})$/);
  return match ? `${match[2]}-${match[1].padStart(2, '0')}` : '';
}

// Si no se escribe lote, se crea uno por mes de vencimiento (así lo que vence igual se junta)
export function batchFor(batchNumber, expiration) {
  const typed = String(batchNumber ?? '').trim();
  return typed || `L${expiration.replaceAll('-', '').slice(0, 6)}`;
}

export function stockItem({ product, quantity, batchNumber, expiration, unitCost }) {
  const item = { productId: product.id, quantity: Number(quantity), unit: 'pack' };
  if (product.trackBatches) {
    const normalized = normalizeExpiration(expiration);
    item.expirationDate = normalized;
    item.batchNumber = batchFor(batchNumber, normalized);
  }
  if (unitCost !== undefined && unitCost !== '' && Number.isFinite(Number(unitCost))) item.unitCost = Number(unitCost);
  return item;
}
