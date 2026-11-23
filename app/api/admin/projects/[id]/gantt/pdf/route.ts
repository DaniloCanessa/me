import { renderToBuffer } from '@react-pdf/renderer';
import type { DocumentProps } from '@react-pdf/renderer';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { isAdminAuthenticated } from '@/lib/auth';
import { cargarGantt, logoPng, nombreArchivo } from '@/lib/gantt-report';
import { GanttPDF } from '@/lib/pdf/GanttPDF';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const { id } = await params;
  const g = await cargarGantt(id);
  if ('error' in g) return Response.json({ error: g.error }, { status: g.status });
  const { project, direccion, sched, hoy, subEstado, avance, atrasoMax, finPlan, dias } = g;

  const el = createElement(GanttPDF, {
    logoSrc: `data:image/png;base64,${logoPng().toString('base64')}`,
    nombre: project.nombre,
    cliente: project.client_name ?? null,
    direccion,
    cotizacion: project.quote_number ?? null,
    fechaInicio: project.fecha_inicio as string,
    fechaTermino: project.fecha_termino,
    finPlan, hoy, subEstado, avance, atrasoMax, sched, dias,
  }) as unknown as ReactElement<DocumentProps>;
  const buffer = await renderToBuffer(el);

  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nombreArchivo(project.nombre)}.pdf"`,
    },
  });
}
