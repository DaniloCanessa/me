import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer';
import type { ScheduledStage, SubEstado } from '@/lib/gantt';
import { isBusinessDay, SUB_ESTADO_INFO } from '@/lib/gantt';
import { EMPRESA } from '@/lib/empresa';

// Carta Gantt en PDF (A4 horizontal): tabla de etapas a la izquierda y barras
// por día a la derecha. El ancho de cada día se ajusta al rango del proyecto.

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const ESTADO = {
  terminada: { label: 'Terminada', bar: '#bbf7d0', fill: '#22c55e', text: '#15803d' },
  atrasada:  { label: 'Atrasada',  bar: '#fecaca', fill: '#ef4444', text: '#dc2626' },
  en_curso:  { label: 'En curso',  bar: '#bfdbfe', fill: '#389fe0', text: '#1d65c5' },
  pendiente: { label: 'Pendiente', bar: '#e5e7eb', fill: '#9ca3af', text: '#6b7280' },
} as const;

const PAGE_W = 842, PAGE_PAD = 26;
const COLS = { n: 16, etapa: 150, resp: 30, dias: 26, inicio: 44, fin: 44, av: 28 };
const TABLA_W = Object.values(COLS).reduce((a, b) => a + b, 0);
const CHART_W = PAGE_W - PAGE_PAD * 2 - TABLA_W;
const ROW_H = 18;

const fmt = (iso: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—');
const fmtCorto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const S = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 8, color: '#1a1a1a', padding: PAGE_PAD, paddingBottom: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 8, borderBottom: '1 solid #389fe0', marginBottom: 10 },
  logo: { width: 170 },
  empresa: { alignItems: 'flex-end' },
  empresaNombre: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#111', marginBottom: 2 },
  empresaLinea: { fontSize: 7.5, color: '#666', marginBottom: 1 },
  titulo: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: '#1d65c5', marginBottom: 3 },
  meta: { fontSize: 8, color: '#555', marginBottom: 2 },
  resumen: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 4, marginBottom: 10 },
  badge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8, fontSize: 8, fontFamily: 'Helvetica-Bold' },
  th: { fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#64748b', textTransform: 'uppercase' },
  td: { fontSize: 7.5, color: '#334155' },
  footer: { position: 'absolute', bottom: 16, left: PAGE_PAD, right: PAGE_PAD, flexDirection: 'row', justifyContent: 'space-between', borderTop: '0.5 solid #e5e7eb', paddingTop: 4 },
  footerText: { fontSize: 7, color: '#9ca3af' },
});

export function GanttPDF({
  logoSrc, nombre, cliente, direccion, cotizacion, fechaInicio, fechaTermino, finPlan, hoy,
  subEstado, avance, atrasoMax, sched, dias,
}: {
  logoSrc: string;
  nombre: string;
  cliente: string | null;
  direccion: string | null;
  cotizacion: string | null;
  fechaInicio: string;
  fechaTermino: string | null;
  finPlan: string | null;
  hoy: string;
  subEstado: SubEstado;
  avance: number;
  atrasoMax: number;
  sched: ScheduledStage[];
  dias: string[];
}) {
  const DW = CHART_W / Math.max(1, dias.length); // ancho de un día
  const idx = (iso: string) => dias.indexOf(iso);
  const info = SUB_ESTADO_INFO[subEstado];
  const badgeColor = {
    sin_planificar: ['#f3f4f6', '#6b7280'], a_tiempo: ['#dcfce7', '#15803d'], en_riesgo: ['#fef9c3', '#854d0e'],
    atrasado: ['#ffedd5', '#c2410c'], muy_atrasado: ['#fee2e2', '#b91c1c'], terminado: ['#dcfce7', '#15803d'],
  }[subEstado];

  // Meses (etiqueta + ancho)
  const meses: { label: string; n: number }[] = [];
  for (const d of dias) {
    const label = `${MESES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
    if (meses.length && meses[meses.length - 1].label === label) meses[meses.length - 1].n++;
    else meses.push({ label, n: 1 });
  }
  // Marcas de día: todos si caben; si no, solo los lunes
  const mostrarTodos = DW >= 9;
  const cuerpoH = sched.length * ROW_H;

  return (
    <Document title={`Carta Gantt ${nombre}`} author={EMPRESA.marca}>
      <Page size="A4" orientation="landscape" style={S.page}>
        {/* Encabezado empresa */}
        <View style={S.header}>
          <Image src={logoSrc} style={S.logo} />
          <View style={S.empresa}>
            <Text style={S.empresaNombre}>{EMPRESA.razonSocial} · RUT {EMPRESA.rut}</Text>
            <Text style={S.empresaLinea}>{EMPRESA.direccion}</Text>
            <Text style={S.empresaLinea}>{EMPRESA.telefono} · {EMPRESA.email}</Text>
            <Text style={S.empresaLinea}>{EMPRESA.web}</Text>
          </View>
        </View>

        {/* Proyecto */}
        <Text style={S.titulo}>Carta Gantt — {nombre}</Text>
        <Text style={S.meta}>Cliente: {cliente ?? '—'}{cotizacion ? `  ·  Cotización ${cotizacion}` : ''}</Text>
        <Text style={S.meta}>Dirección instalación: {direccion ?? '—'}</Text>
        <Text style={S.meta}>
          Inicio {fmt(fechaInicio)}  ·  Término proyecto {fmt(fechaTermino)}  ·  Fin según etapas {fmt(finPlan)}  ·  Generado {fmt(hoy)}
        </Text>
        <View style={S.resumen}>
          <Text style={[S.badge, { backgroundColor: badgeColor[0], color: badgeColor[1] }]}>{info.label}</Text>
          <Text style={{ fontSize: 8 }}>Avance <Text style={{ fontFamily: 'Helvetica-Bold' }}>{avance}%</Text></Text>
          {atrasoMax > 0 && <Text style={{ fontSize: 8, color: '#dc2626' }}>Atraso máx. {atrasoMax} días hábiles</Text>}
        </View>

        {/* Tabla + gráfico */}
        <View style={{ flexDirection: 'row', border: '0.5 solid #e5e7eb' }}>
          {/* Tabla */}
          <View style={{ width: TABLA_W, borderRight: '0.5 solid #e5e7eb' }}>
            <View style={{ flexDirection: 'row', height: 26, alignItems: 'flex-end', paddingBottom: 3, backgroundColor: '#f8fafc', borderBottom: '0.5 solid #e5e7eb' }}>
              <Text style={[S.th, { width: COLS.n, textAlign: 'center' }]}>#</Text>
              <Text style={[S.th, { width: COLS.etapa, paddingLeft: 3 }]}>Etapa</Text>
              <Text style={[S.th, { width: COLS.resp, textAlign: 'center' }]}>Resp.</Text>
              <Text style={[S.th, { width: COLS.dias, textAlign: 'center' }]}>Días</Text>
              <Text style={[S.th, { width: COLS.inicio, textAlign: 'center' }]}>Inicio</Text>
              <Text style={[S.th, { width: COLS.fin, textAlign: 'center' }]}>Término</Text>
              <Text style={[S.th, { width: COLS.av, textAlign: 'center' }]}>Av.</Text>
            </View>
            {sched.map((s, k) => (
              <View key={s.id} style={{ flexDirection: 'row', height: ROW_H, alignItems: 'center', borderBottom: '0.5 solid #f1f5f9', backgroundColor: k % 2 ? '#fcfcfd' : '#ffffff' }}>
                <Text style={[S.td, { width: COLS.n, textAlign: 'center', color: '#9ca3af' }]}>{k + 1}</Text>
                <Text style={[S.td, { width: COLS.etapa, paddingLeft: 3, fontSize: s.nombre.length > 38 ? 6.5 : 7.5 }]}>
                  {s.nombre.length > 52 ? s.nombre.slice(0, 50) + '…' : s.nombre}
                </Text>
                <Text style={[S.td, { width: COLS.resp, textAlign: 'center', fontFamily: 'Helvetica-Bold', color: '#1d65c5' }]}>{s.responsable ?? ''}</Text>
                <Text style={[S.td, { width: COLS.dias, textAlign: 'center' }]}>{s.duracion_dias}</Text>
                <Text style={[S.td, { width: COLS.inicio, textAlign: 'center' }]}>{fmtCorto(s.inicio)}</Text>
                <Text style={[S.td, { width: COLS.fin, textAlign: 'center' }]}>
                  {fmtCorto(s.fin)}
                  {(s.desvioDias ?? 0) !== 0 && (
                    <Text style={{ color: (s.desvioDias ?? 0) > 0 ? '#dc2626' : '#15803d', fontFamily: 'Helvetica-Bold' }}>
                      {' '}{(s.desvioDias ?? 0) > 0 ? `+${s.desvioDias}` : `−${-(s.desvioDias ?? 0)}`}
                    </Text>
                  )}
                </Text>
                <Text style={[S.td, { width: COLS.av, textAlign: 'center', color: ESTADO[s.estado].text }]}>{s.avance_pct}%</Text>
              </View>
            ))}
          </View>

          {/* Gráfico */}
          <View style={{ width: CHART_W }}>
            {/* Meses */}
            <View style={{ flexDirection: 'row', height: 13, backgroundColor: '#f8fafc' }}>
              {meses.map((m, i) => (
                <Text key={i} style={{ width: m.n * DW, fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#64748b', paddingLeft: 2, paddingTop: 3, borderRight: '0.5 solid #e5e7eb', overflow: 'hidden' }}>
                  {m.n * DW > 34 ? m.label : ''}
                </Text>
              ))}
            </View>
            {/* Días */}
            <View style={{ flexDirection: 'row', height: 13, backgroundColor: '#f8fafc', borderBottom: '0.5 solid #e5e7eb' }}>
              {dias.map(d => {
                const lunes = new Date(`${d}T00:00:00Z`).getUTCDay() === 1;
                return (
                  <Text key={d} style={{ width: DW, fontSize: 5.5, textAlign: mostrarTodos ? 'center' : 'left', paddingTop: 3, color: d === hoy ? '#1d65c5' : '#9ca3af', backgroundColor: isBusinessDay(d) ? undefined : '#eef0f3' }}>
                    {mostrarTodos || lunes ? Number(d.slice(8, 10)) : ''}
                  </Text>
                );
              })}
            </View>
            {/* Cuerpo */}
            <View style={{ position: 'relative', height: cuerpoH }}>
              {/* Fines de semana */}
              {dias.map((d, i) => !isBusinessDay(d) && (
                <View key={d} style={{ position: 'absolute', top: 0, left: i * DW, width: DW, height: cuerpoH, backgroundColor: '#f6f7f9' }} />
              ))}
              {/* Líneas de fila */}
              {sched.map((s, k) => (
                <View key={s.id} style={{ position: 'absolute', left: 0, top: (k + 1) * ROW_H - 0.5, width: CHART_W, height: 0.5, backgroundColor: '#f1f5f9' }} />
              ))}
              {/* Barras */}
              {sched.map((s, k) => {
                const a = idx(s.inicio), b = idx(s.fin);
                if (a < 0 || b < 0) return null;
                const w = Math.max(2, (b - a + 1) * DW - 1);
                const e = ESTADO[s.estado];
                return (
                  <View key={s.id} style={{ position: 'absolute', top: k * ROW_H + 5, left: a * DW + 0.5, width: w, height: ROW_H - 10, backgroundColor: e.bar, borderRadius: 2 }}>
                    <View style={{ width: (w * s.avance_pct) / 100, height: ROW_H - 10, backgroundColor: e.fill, borderRadius: 2 }} />
                  </View>
                );
              })}
              {/* Hoy y término */}
              {idx(hoy) >= 0 && (
                <View style={{ position: 'absolute', top: 0, left: idx(hoy) * DW + DW / 2, width: 1, height: cuerpoH, backgroundColor: '#389fe0' }} />
              )}
              {fechaTermino && idx(fechaTermino) >= 0 && (
                <View style={{ position: 'absolute', top: 0, left: (idx(fechaTermino) + 1) * DW - 1, width: 1.2, height: cuerpoH, backgroundColor: '#ef4444' }} />
              )}
            </View>
          </View>
        </View>

        {/* Leyenda */}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 8, alignItems: 'center' }}>
          {(['terminada', 'en_curso', 'atrasada', 'pendiente'] as const).map(k => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <View style={{ width: 12, height: 6, backgroundColor: ESTADO[k].fill, borderRadius: 1 }} />
              <Text style={{ fontSize: 7, color: '#555' }}>{ESTADO[k].label}</Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <View style={{ width: 1, height: 8, backgroundColor: '#389fe0' }} /><Text style={{ fontSize: 7, color: '#555' }}>Hoy</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <View style={{ width: 1.2, height: 8, backgroundColor: '#ef4444' }} /><Text style={{ fontSize: 7, color: '#555' }}>Término del proyecto</Text>
          </View>
          <Text style={{ fontSize: 7, color: '#9ca3af' }}>· Duraciones en días hábiles (lun–vie). Color fuerte = avance.</Text>
        </View>

        <View style={S.footer} fixed>
          <Text style={S.footerText}>{EMPRESA.marca} · {EMPRESA.web}</Text>
          <Text style={S.footerText} render={({ pageNumber, totalPages }) => `${nombre} · pág. ${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
