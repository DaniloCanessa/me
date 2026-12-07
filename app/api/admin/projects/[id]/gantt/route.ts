import ExcelJS from 'exceljs';
import { isAdminAuthenticated } from '@/lib/auth';
import { isBusinessDay, SUB_ESTADO_INFO } from '@/lib/gantt';
import { cargarGantt, logoPng, nombreArchivo } from '@/lib/gantt-report';
import { EMPRESA } from '@/lib/empresa';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ESTADO_LABEL = { terminada: 'Terminada', atrasada: 'Atrasada', en_curso: 'En curso', pendiente: 'Pendiente' } as const;
const COLOR = { terminada: 'FF22C55E', atrasada: 'FFEF4444', en_curso: 'FF389FE0', pendiente: 'FF9CA3AF' } as const;
const COLOR_CLARO = { terminada: 'FFBBF7D0', atrasada: 'FFFECACA', en_curso: 'FFBFDBFE', pendiente: 'FFE5E7EB' } as const;

const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const dateCell = (iso: string) => new Date(`${iso}T12:00:00Z`);
const fmtCL = (iso: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—');

// Filas del documento
const R_TITULO = 6;   // título + datos del proyecto (6–10)
const R_MESES = 12;
const R_HEAD = 13;
const R_ETAPAS = 14;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthenticated())) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const { id } = await params;
  const g = await cargarGantt(id);
  if ('error' in g) return Response.json({ error: g.error }, { status: g.status });
  const { project, direccion, sched, hoy, subEstado, avance, atrasoMax, finPlan, dias } = g;

  const wb = new ExcelJS.Workbook();
  wb.creator = EMPRESA.marca;
  const ws = wb.addWorksheet('Carta Gantt', { views: [{ state: 'frozen', xSplit: 8, ySplit: R_HEAD }] });

  const FIJAS = ['#', 'Etapa', 'Resp.', 'Días háb.', 'Inicio', 'Término', 'Avance', 'Estado'];
  ws.columns = [
    { width: 4 }, { width: 34 }, { width: 7 }, { width: 9 }, { width: 11 }, { width: 11 }, { width: 8 }, { width: 11 },
    ...dias.map(() => ({ width: 3.2 })),
  ];

  // ── Encabezado: logo + datos de la empresa ──
  const logoId = wb.addImage({ buffer: logoPng() as unknown as ExcelJS.Buffer, extension: 'png' });
  ws.addImage(logoId, { tl: { col: 0.2, row: 0.3 }, ext: { width: 240, height: 72 } });
  for (let r = 1; r <= 4; r++) ws.getRow(r).height = 16;
  const empresa = [
    `${EMPRESA.razonSocial} · RUT ${EMPRESA.rut}`,
    EMPRESA.direccion,
    `${EMPRESA.telefono} · ${EMPRESA.email}`,
    EMPRESA.web,
  ];
  empresa.forEach((t, i) => {
    const c = ws.getCell(i + 1, 4);
    c.value = t;
    c.font = { size: 9, bold: i === 0, color: { argb: i === 0 ? 'FF111111' : 'FF6B7280' } };
  });
  for (let col = 1; col <= FIJAS.length + dias.length; col++) {
    ws.getCell(5, col).border = { bottom: { style: 'thin', color: { argb: 'FF389FE0' } } };
  }

  // ── Datos del proyecto ──
  ws.getCell(R_TITULO, 1).value = `Carta Gantt — ${project.nombre}`;
  ws.getCell(R_TITULO, 1).font = { bold: true, size: 14, color: { argb: 'FF1D65C5' } };
  ws.getCell(R_TITULO + 1, 1).value =
    `Cliente: ${project.client_name ?? '—'}${project.quote_number ? ` · Cotización ${project.quote_number}` : ''}`;
  ws.getCell(R_TITULO + 2, 1).value = `Dirección instalación: ${direccion ?? '—'}`;
  ws.getCell(R_TITULO + 3, 1).value =
    `Inicio ${fmtCL(project.fecha_inicio)} · Término proyecto ${fmtCL(project.fecha_termino)} · Fin según etapas ${fmtCL(finPlan)}`;
  ws.getCell(R_TITULO + 4, 1).value =
    `Estado: ${SUB_ESTADO_INFO[subEstado].label} · Avance ${avance}%${atrasoMax > 0 ? ` · Atraso máx. ${atrasoMax} días hábiles` : ''} · Generado ${fmtCL(hoy)}`;
  ws.getCell(R_TITULO + 4, 1).font = { bold: true };

  // ── Meses y encabezados ──
  const C0 = FIJAS.length + 1;
  let mesIni = 0;
  dias.forEach((d, i) => {
    const fin = i === dias.length - 1 || dias[i + 1].slice(0, 7) !== d.slice(0, 7);
    if (fin) {
      const a = C0 + mesIni, b = C0 + i;
      if (b > a) ws.mergeCells(R_MESES, a, R_MESES, b);
      const c = ws.getCell(R_MESES, a);
      c.value = `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`.toUpperCase();
      c.font = { bold: true, size: 9 };
      c.alignment = { horizontal: 'center' };
      c.fill = fill('FFEFF4FA');
      mesIni = i + 1;
    }
  });
  const head = ws.getRow(R_HEAD);
  FIJAS.forEach((t, i) => { head.getCell(i + 1).value = t; });
  dias.forEach((d, i) => {
    const c = head.getCell(C0 + i);
    c.value = Number(d.slice(8, 10));
    c.alignment = { horizontal: 'center' };
    c.font = { size: 8, bold: d === hoy, color: { argb: d === hoy ? 'FF1D65C5' : 'FF6B7280' } };
    if (!isBusinessDay(d)) c.fill = fill('FFF3F4F6');
  });
  head.font = { bold: true };
  for (let i = 1; i <= FIJAS.length; i++) head.getCell(i).fill = fill('FFEFF4FA');

  // ── Etapas ──
  sched.forEach((s, k) => {
    const r = ws.getRow(R_ETAPAS + k);
    r.getCell(1).value = k + 1;
    r.getCell(2).value = s.nombre + (s.notas ? ` — ${s.notas}` : '');
    r.getCell(3).value = s.responsable ?? '';
    r.getCell(3).alignment = { horizontal: 'center' };
    r.getCell(4).value = s.duracion_dias;
    r.getCell(5).value = dateCell(s.inicio); r.getCell(5).numFmt = 'dd-mm-yyyy';
    r.getCell(6).value = dateCell(s.fin);    r.getCell(6).numFmt = 'dd-mm-yyyy';
    r.getCell(7).value = s.avance_pct / 100; r.getCell(7).numFmt = '0%';
    const desvio = s.desvioDias === null ? ''
      : ` · real ${s.finReal!.slice(8, 10)}-${s.finReal!.slice(5, 7)} (${s.desvioDias === 0 ? 'a tiempo' : s.desvioDias > 0 ? `+${s.desvioDias} d` : `−${-s.desvioDias} d`})`;
    r.getCell(8).value = ESTADO_LABEL[s.estado] + (s.atrasoDias > 0 ? ` (${s.atrasoDias} d)` : '') + desvio;
    r.getCell(8).font = { color: { argb: COLOR[s.estado] } };

    // Barra: días hábiles dentro de la etapa; la parte avanzada en color fuerte
    const habiles = dias.filter(d => d >= s.inicio && d <= s.fin && isBusinessDay(d));
    const hechos = Math.round(habiles.length * s.avance_pct / 100);
    dias.forEach((d, i) => {
      const c = r.getCell(C0 + i);
      if (d >= s.inicio && d <= s.fin) {
        if (isBusinessDay(d)) c.fill = fill(habiles.indexOf(d) < hechos ? COLOR[s.estado] : COLOR_CLARO[s.estado]);
        else c.fill = fill('FFF3F4F6');
      } else if (!isBusinessDay(d)) {
        c.fill = fill('FFF9FAFB');
      }
      if (d === hoy) c.border = { left: { style: 'thin', color: { argb: 'FF389FE0' } } };
      if (d === project.fecha_termino) c.border = { ...c.border, right: { style: 'medium', color: { argb: 'FFEF4444' } } };
    });
  });

  const rNota = R_ETAPAS + sched.length + 1;
  ws.getCell(rNota, 2).value =
    'Duraciones en días hábiles (lunes a viernes, sin feriados). Color fuerte = avance; borde azul = hoy; borde rojo = término del proyecto.';
  ws.getCell(rNota, 2).font = { italic: true, size: 9, color: { argb: 'FF6B7280' } };
  ws.getCell(rNota + 1, 2).value = `${EMPRESA.marca} · ${EMPRESA.web}`;
  ws.getCell(rNota + 1, 2).font = { size: 9, color: { argb: 'FF389FE0' } };

  // Impresión: horizontal, ajustado a una página de ancho
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreArchivo(project.nombre)}.xlsx"`,
    },
  });
}
