import { useEffect, useRef } from 'react';
import { api } from './api.js';

// La pistola funciona como un teclado muy rápido que termina en Enter (o Tab).
const MAX_GAP = 50; // ms entre teclas; una persona escribe más despacio
const MIN_LENGTH = 4;

// Si la pistola escribió dentro de otro campo (p. ej. "efectivo recibido"), se deja como estaba.
function restore(field, value) {
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set;
  setter.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

// Escucha la pistola en toda la pantalla, sin importar dónde esté el cursor.
export function useScanner(onScan, enabled = true) {
  const handler = useRef(onScan);
  handler.current = onScan;

  useEffect(() => {
    if (!enabled) return undefined;
    let code = '';
    let last = 0;
    let field = null;
    let before = '';
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const fast = event.timeStamp - last <= MAX_GAP;
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (fast && code.length >= MIN_LENGTH) {
          event.preventDefault(); // que no envíe formularios ni pulse botones
          event.stopPropagation();
          restore(field, before);
          handler.current(code);
        }
        code = '';
        return;
      }
      if (event.key.length !== 1) return;
      if (!fast || !code) {
        code = '';
        field = event.target;
        before = field.value;
      }
      code += event.key;
      last = event.timeStamp;
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [enabled]);
}

// Busca el producto cuyo código de barras es exactamente el escaneado.
export async function findByBarcode(code) {
  const { data } = await api.get('/products', { query: { search: code, limit: 100, isActive: true } });
  const text = code.trim().toLowerCase();
  return { items: data.items, match: data.items.find((p) => p.barcode?.toLowerCase() === text) ?? null };
}
