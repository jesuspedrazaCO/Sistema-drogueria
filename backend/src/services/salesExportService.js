import { Sale, AuditLog, User } from '../models/index.js';

const ACTION = 'sales_report_downloaded';

// Devuelve las ventas del periodo y deja constancia de quién las pidió.
// Se usa AuditLog.create (no audit()) a propósito: sin registro no hay reporte.
export async function exportSales({ from, to }, user, meta) {
  const filter = { status: 'completed', createdAt: { $gte: from, $lte: to } };
  // El vendedor solo ve sus propias ventas, igual que en el historial
  if (user.role === 'vendedor') filter.soldBy = user._id;

  const sales = await Sale.find(filter).sort({ createdAt: 1 }).limit(5001).lean();
  const truncated = sales.length > 5000;
  if (truncated) sales.pop();

  const author = await User.findById(user._id).select('name email').lean();
  const log = await AuditLog.create({
    user: user._id,
    userEmail: user.email,
    action: ACTION,
    entity: 'Report',
    metadata: { name: author?.name, from, to, sales: sales.length },
    ip: meta?.ip,
  });

  return {
    folio: String(log._id).slice(-8).toUpperCase(),
    generatedBy: author?.name ?? user.email,
    generatedAt: log.createdAt,
    truncated,
    sales: sales.map((s) => ({
      receipt: s.receiptNumber,
      date: s.createdAt,
      method: s.paymentMethod,
      total: s.total,
      items: s.items.map((i) => ({ name: i.name, area: i.area, quantity: i.quantity, total: i.lineTotal })),
    })),
  };
}

export async function exportHistory(user) {
  const filter = { action: ACTION };
  if (user.role !== 'admin') filter.user = user._id;
  const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(50).lean();
  return logs.map((l) => ({
    folio: String(l._id).slice(-8).toUpperCase(),
    name: l.metadata?.name ?? l.userEmail,
    at: l.createdAt,
    from: l.metadata?.from,
    to: l.metadata?.to,
    sales: l.metadata?.sales,
  }));
}
