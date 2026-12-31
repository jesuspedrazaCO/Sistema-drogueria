import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api.js';
import { rangeById } from '../lib/ranges.js';
import { formatDateTime } from '../lib/format.js';
import { downloadSalesPdf } from '../lib/salesPdf.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { Button } from '../components/ui/Button.jsx';
import { RangePicker } from '../components/RangePicker.jsx';

export default function SalesExport() {
  const [rangeId, setRangeId] = useState('month');
  const { from, to } = rangeById(rangeId).get();
  const client = useQueryClient();
  const history = useQuery({ queryKey: ['sales-export'], queryFn: () => api.get('/reports/sales-export/history') });
  const download = useMutation({
    mutationFn: () => api.post(`/reports/sales-export?from=${from}&to=${to}`, {}),
    onSuccess: (res) => {
      downloadSalesPdf(res.data, from, to);
      client.invalidateQueries({ queryKey: ['sales-export'] });
    },
  });

  return (
    <>
      <PageHeader title="Reporte de ventas" subtitle="Descárgalo en PDF para enviarlo" />
      <div className="mb-4"><RangePicker value={rangeId} onChange={setRangeId} /></div>
      {download.error && <p role="alert" className="mb-4 rounded-xl bg-bad-bg px-4 py-3 text-bad">{errorMessage(download.error)}</p>}
      <Button size="lg" loading={download.isPending} onClick={() => download.mutate()}>Descargar PDF</Button>
      <Card className="mt-6">
        <CardHeader title="Quién ha generado reportes" />
        <ul className="divide-y">
          {(history.data?.data.items ?? []).map((h) => (
            <li key={h.folio} className="py-2 text-sm text-ink">
              <strong>{h.name}</strong> descargó un reporte el {formatDateTime(h.at)} ({h.sales} ventas, folio {h.folio})
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
