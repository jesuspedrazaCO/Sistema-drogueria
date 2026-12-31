// PDF sin librerías (funciona sin internet). Courier: cada letra mide igual y las columnas cuadran.
const money = (n) => '$' + Math.round(n ?? 0).toLocaleString('es-CO');
const when = (d) => new Date(d).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' });
const cut = (t, n) => String(t).slice(0, n).padEnd(n);
const esc = (t) => t.replace(/[^\x20-\x7e\xa0-\xff]/g, ' ').replace(/[\\()]/g, '\\$&');
const AREA = { drogueria: 'Droguería', ferreteria: 'Ferretería' };
const PAY = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };

function reportLines(r, from, to) {
  const out = ['REPORTE DE VENTAS', `Periodo: ${from} a ${to}`, `Generado por: ${r.generatedBy}  el ${when(r.generatedAt)}`, `Folio: ${r.folio}`, ''];
  if (r.truncated) out.push('AVISO: reporte incompleto (máximo 5000 ventas). Usa un periodo más corto.', '');
  const areas = {}, pays = {};
  for (const s of r.sales) {
    out.push(`Recibo ${s.receipt}  ${when(s.date)}  ${PAY[s.method] ?? s.method}  Total ${money(s.total)}`);
    pays[s.method] = (pays[s.method] ?? 0) + s.total;
    for (const i of s.items) {
      areas[i.area] = (areas[i.area] ?? 0) + i.total;
      out.push(`  ${cut(i.name, 44)} ${cut(AREA[i.area] ?? '', 11)} ${String(i.quantity).padStart(5)} ${money(i.total).padStart(14)}`);
    }
  }
  out.push('', `Ventas: ${r.sales.length}`);
  for (const [k, v] of Object.entries(areas)) out.push(`${AREA[k] ?? k}: ${money(v)}`);
  for (const [k, v] of Object.entries(pays)) out.push(`${PAY[k] ?? k}: ${money(v)}`);
  out.push(`TOTAL: ${money(r.sales.reduce((a, s) => a + s.total, 0))}`);
  return out;
}

export const downloadSalesPdf = (report, from, to) => makePdf(reportLines(report, from, to), `ventas_${from}_${to}.pdf`);

// Reporte general de la página Reportes. profit e inventory llegan solo si el rol puede verlos.
export function downloadReportPdf({ from, to, sales, top, topBy, profit, inventory }) {
  const out = ['REPORTE GENERAL', `Periodo: ${from} a ${to}`, `Generado: ${when(Date.now())}`, ''];
  const t = sales.totals;
  out.push('RESUMEN', `Ventas: ${money(t.sales)}   N. de ventas: ${t.count}   Ticket promedio: ${money(t.averageTicket)}`, '', 'VENTAS POR AREA');
  for (const r of sales.byArea ?? []) out.push(`  ${cut(AREA[r.area] ?? r.area, 20)} ${money(r.sales).padStart(14)}`);
  out.push('', 'MEDIOS DE PAGO');
  for (const r of sales.byPaymentMethod) out.push(`  ${cut(PAY[r.method] ?? r.method, 20)} ${money(r.sales).padStart(14)}`);
  out.push('', `MAS VENDIDOS (por ${topBy === 'revenue' ? 'ingresos' : 'unidades'})`);
  for (const r of top) out.push(`  ${cut(r.name, 40)} ${cut(AREA[r.area] ?? '', 11)} ${String(r.quantity).padStart(6)} ${money(r.revenue).padStart(14)}`);
  if (profit) {
    out.push('', 'UTILIDAD', `  Ventas sin IVA: ${money(profit.sales.revenueWithoutTax)}`, `  Costo de lo vendido: ${money(profit.costOfGoodsSold)}`,
      `  Utilidad bruta: ${money(profit.grossProfit)} (margen ${profit.grossMarginPct}%)`, `  Gastos: ${money(profit.expenses.total)}`, `  Utilidad neta: ${money(profit.netProfit)}`);
  }
  if (inventory) {
    out.push('', 'INVENTARIO HOY', `  Unidades: ${inventory.totals.units}   A costo: ${money(inventory.totals.costValue)}   A venta: ${money(inventory.totals.saleValue)}`);
    for (const r of inventory.byArea) out.push(`  ${cut(AREA[r._id ?? r.area] ?? '', 12)} ${r.units} u.  costo ${money(r.costValue)}  venta ${money(r.saleValue)}`);
  }
  return makePdf(out, `reporte_${from}_${to}.pdf`);
}

function makePdf(lines, filename) {
  const pages = [];
  for (let i = 0; i < lines.length; i += 62) pages.push(lines.slice(i, i + 62));
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'];
  const kids = [];
  pages.forEach((page, n) => {
    const body = `BT /F1 9 Tf 12 TL 40 800 Td ${page.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET BT /F1 8 Tf 480 30 Td (Pag. ${n + 1} de ${pages.length}) Tj ET`;
    const id = objs.length + 1;
    kids.push(`${id} 0 R`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`);
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = Uint8Array.from(pdf, (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return bytes;
}
