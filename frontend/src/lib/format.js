const TZ = 'America/Bogota';

const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('es-CO');

export const formatCOP = (value) => cop.format(value ?? 0);
export const formatCompactCOP = (value) => `$${compact.format(value ?? 0)}`;
export const formatNumber = (value) => integer.format(value ?? 0);

// El stock se guarda siempre en unidades. Con varias unidades por caja se muestra "3 cajas + 4 u".
export function formatStock(units, perPack = 1) {
  const total = units ?? 0;
  if (!perPack || perPack <= 1) return formatNumber(total);
  const boxes = Math.floor(total / perPack);
  const rest = total % perPack;
  const boxText = `${formatNumber(boxes)} ${boxes === 1 ? 'caja' : 'cajas'}`;
  if (boxes === 0) return `${formatNumber(rest)} u`;
  return rest === 0 ? boxText : `${boxText} + ${formatNumber(rest)} u`;
}

// Cantidad de una línea de venta o compra: "2 u" (sueltas), "1 caja", "3 cajas" o solo el número.
export function formatLineQty(quantity, { unit, unitsPerPack = 1 } = {}) {
  if (unit === 'unit' && unitsPerPack > 1) return `${formatNumber(quantity)} u`;
  if (unitsPerPack > 1) return `${formatNumber(quantity)} ${quantity === 1 ? 'caja' : 'cajas'}`;
  return formatNumber(quantity);
}

// Cantidad suelta en unidades ("34 u"); sin fraccionamiento es solo el número.
export const formatUnits = (units, perPack = 1) => (perPack > 1 ? `${formatNumber(units)} u` : formatNumber(units));

const dateFormat = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ });
export const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '—');

// "domingo, 8 de noviembre"
const longDay = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
export const formatLongDay = (date = new Date()) => longDay.format(date);

export function greeting(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: TZ }).format(date)) % 24;
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

// Últimos n días (AAAA-MM-DD, hora de Colombia), del más antiguo al de hoy
export function lastDays(n) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 24 * 60 * 60 * 1000)));
}

const weekday = new Intl.DateTimeFormat('es-CO', { weekday: 'short', timeZone: 'UTC' });
export const weekdayShort = (ymd) => weekday.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '');

const dateTime = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ });
export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : '—');

// "AAAA-MM-DD" (fecha sin hora) -> "9 de nov de 2026", sin que la zona horaria la corra un día
export const formatYMD = (ymd) => formatDate(`${ymd}T12:00:00Z`);
