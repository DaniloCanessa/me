import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer';
import { EMPRESA } from '@/lib/empresa';
import { formatFecha } from '@/lib/quote-date';

// Estado de cuenta de un proyecto para el cliente: valor del proyecto
// (cotización + adicionales aprobados + recargo tarjeta), pagos recibidos y
// saldo a pagar. Los montos vienen ya calculados con resumenCobro().

export type EstadoCuentaLinea = { concepto: string; detalle?: string | null; monto: number };
export type EstadoCuentaPago  = { fecha: string; medio: string; documento: string | null; monto: number };

export type EstadoCuentaProps = {
  logoSrc: string;
  fechaEmision: string;           // YYYY-MM-DD
  proyecto: string;
  cotizacion: string | null;
  cliente: { nombre: string; rut: string | null; atencion: string | null; email: string | null; telefono: string | null };
  direccion: string | null;
  formaPago: 'contado' | 'tarjeta' | null;
  pctTarjeta: number;
  lineas: EstadoCuentaLinea[];    // composición del valor del proyecto (c/IVA)
  total: number;
  pagos: EstadoCuentaPago[];
  totalPagado: number;
  saldo: number;
};

const AZUL = '#1d65c5';

const S = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 9, color: '#1a1a1a', padding: '40 48 56 48', backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 },
  logo: { width: 200, marginTop: -8 },
  headerRight: { alignItems: 'flex-end' },
  titulo: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: AZUL, marginBottom: 3 },
  meta: { fontSize: 8, color: '#888', marginTop: 2 },
  twoCol: { flexDirection: 'row', gap: 24, marginBottom: 18 },
  col: { flex: 1 },
  colTitle: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: '#389fe0', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 5 },
  colLine: { fontSize: 8.5, color: '#333', marginBottom: 2 },
  colSub: { fontSize: 7.5, color: '#888', marginBottom: 1 },
  seccion: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#389fe0', textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 6, marginBottom: 6 },
  th: { flexDirection: 'row', backgroundColor: '#f8fafc', borderTop: '1 solid #e2e8f0', borderBottom: '1 solid #e2e8f0', paddingVertical: 5 },
  tr: { flexDirection: 'row', borderBottom: '0.5 solid #f1f5f9', paddingVertical: 5 },
  thText: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#64748b', textTransform: 'uppercase' },
  cConcepto: { flex: 1, paddingHorizontal: 6 },
  cFecha: { width: 84, paddingHorizontal: 6 },
  cMedio: { width: 110, paddingHorizontal: 6 },
  cMonto: { width: 90, textAlign: 'right', paddingRight: 6 },
  td: { fontSize: 8.5, color: '#1e293b' },
  tdSub: { fontSize: 7.5, color: '#64748b', marginTop: 1 },
  tdMonto: { fontSize: 8.5, color: '#0f172a', fontFamily: 'Helvetica-Bold' },
  rowTotal: { flexDirection: 'row', paddingVertical: 6, borderTop: '1 solid #cbd5e1' },
  totalLabel: { flex: 1, paddingHorizontal: 6, fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#334155' },
  totalValue: { width: 90, textAlign: 'right', paddingRight: 6, fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#0f172a' },
  vacio: { fontSize: 8.5, color: '#94a3b8', paddingVertical: 8, paddingHorizontal: 6 },
  saldoWrap: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 18 },
  saldoBox: { width: 260 },
  resumenRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, paddingLeft: 6, paddingRight: 6, borderBottom: '0.5 solid #f1f5f9' },
  resumenLabel: { fontSize: 8.5, color: '#475569' },
  resumenValue: { fontSize: 8.5, color: '#334155', fontFamily: 'Helvetica-Bold' },
  saldoFinal: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, paddingLeft: 10, paddingRight: 6, marginTop: 4, backgroundColor: AZUL, borderRadius: 4 },
  saldoFinalOk: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, paddingLeft: 10, paddingRight: 6, marginTop: 4, backgroundColor: '#15803d', borderRadius: 4 },
  saldoText: { fontSize: 11, color: '#ffffff', fontFamily: 'Helvetica-Bold' },
  nota: { fontSize: 7.5, color: '#64748b', marginTop: 4, textAlign: 'right' },
  bottom: { marginTop: 24, flexDirection: 'row', gap: 16, borderTop: '1 solid #e5e7eb', paddingTop: 14 },
  bottomCol: { flex: 1 },
  bRow: { flexDirection: 'row', marginBottom: 2 },
  bLabel: { fontSize: 8, color: '#94a3b8', width: 80 },
  bValue: { fontSize: 8, color: '#334155', flex: 1 },
  bText: { fontSize: 8, color: '#475569', lineHeight: 1.5 },
  footer: { position: 'absolute', bottom: 24, left: 48, right: 48, flexDirection: 'row', justifyContent: 'space-between', borderTop: '0.5 solid #e2e8f0', paddingTop: 6 },
  footerText: { fontSize: 7, color: '#94a3b8' },
});

function clp(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n);
}

export function EstadoCuentaPDF(p: EstadoCuentaProps) {
  const pagado = p.saldo <= 0;
  const pct = p.pctTarjeta.toFixed(2).replace('.', ',');
  return (
    <Document title={`Estado de cuenta ${p.proyecto}`} author={EMPRESA.marca}>
      <Page size="A4" style={S.page}>
        {/* Encabezado */}
        <View style={S.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={p.logoSrc} style={S.logo} />
          <View style={S.headerRight}>
            <Text style={S.titulo}>Estado de cuenta</Text>
            <Text style={S.meta}>Fecha: {formatFecha(p.fechaEmision)}</Text>
            {p.cotizacion && <Text style={S.meta}>Cotización: {p.cotizacion}</Text>}
          </View>
        </View>

        {/* Cliente / proyecto */}
        <View style={S.twoCol}>
          <View style={S.col}>
            <Text style={S.colTitle}>Cliente</Text>
            <Text style={S.colLine}>{p.cliente.nombre}</Text>
            {p.cliente.rut && <Text style={S.colSub}>RUT {p.cliente.rut}</Text>}
            {p.cliente.atencion && <Text style={S.colSub}>Atención: {p.cliente.atencion}</Text>}
            {p.cliente.email && <Text style={S.colSub}>{p.cliente.email}</Text>}
            {p.cliente.telefono && <Text style={S.colSub}>{p.cliente.telefono}</Text>}
          </View>
          <View style={S.col}>
            <Text style={S.colTitle}>Proyecto</Text>
            <Text style={S.colLine}>{p.proyecto}</Text>
            {p.direccion && <Text style={S.colSub}>{p.direccion}</Text>}
            <Text style={S.colSub}>
              Forma de pago: {p.formaPago === 'tarjeta' ? `tarjeta (recargo Transbank ${pct}% + IVA)` : 'contado'}
            </Text>
          </View>
        </View>

        {/* Valor del proyecto */}
        <Text style={S.seccion}>Valor del proyecto (IVA incluido)</Text>
        <View style={S.th}>
          <Text style={[S.thText, S.cConcepto]}>Concepto</Text>
          <Text style={[S.thText, S.cMonto]}>Monto</Text>
        </View>
        {p.lineas.map((l, i) => (
          <View key={i} style={S.tr} wrap={false}>
            <View style={S.cConcepto}>
              <Text style={S.td}>{l.concepto}</Text>
              {l.detalle && <Text style={S.tdSub}>{l.detalle}</Text>}
            </View>
            <Text style={[S.tdMonto, S.cMonto]}>{clp(l.monto)}</Text>
          </View>
        ))}
        <View style={S.rowTotal}>
          <Text style={S.totalLabel}>Total del proyecto</Text>
          <Text style={S.totalValue}>{clp(p.total)}</Text>
        </View>

        {/* Pagos */}
        <Text style={[S.seccion, { marginTop: 16 }]}>Pagos recibidos</Text>
        <View style={S.th}>
          <Text style={[S.thText, S.cFecha]}>Fecha</Text>
          <Text style={[S.thText, S.cMedio]}>Medio de pago</Text>
          <Text style={[S.thText, S.cConcepto]}>Documento</Text>
          <Text style={[S.thText, S.cMonto]}>Monto</Text>
        </View>
        {p.pagos.length === 0 ? (
          <Text style={S.vacio}>Aún no se registran pagos.</Text>
        ) : p.pagos.map((pg, i) => (
          <View key={i} style={S.tr} wrap={false}>
            <Text style={[S.td, S.cFecha]}>{formatFecha(pg.fecha, 'short')}</Text>
            <Text style={[S.td, S.cMedio]}>{pg.medio}</Text>
            <Text style={[S.td, S.cConcepto]}>{pg.documento ?? '—'}</Text>
            <Text style={[S.tdMonto, S.cMonto]}>{clp(pg.monto)}</Text>
          </View>
        ))}
        <View style={S.rowTotal}>
          <Text style={S.totalLabel}>Total pagado</Text>
          <Text style={S.totalValue}>{clp(p.totalPagado)}</Text>
        </View>

        {/* Saldo */}
        <View style={S.saldoWrap} wrap={false}>
          <View style={S.saldoBox}>
            <View style={S.resumenRow}>
              <Text style={S.resumenLabel}>Total del proyecto</Text>
              <Text style={S.resumenValue}>{clp(p.total)}</Text>
            </View>
            <View style={S.resumenRow}>
              <Text style={S.resumenLabel}>Total pagado</Text>
              <Text style={S.resumenValue}>− {clp(p.totalPagado)}</Text>
            </View>
            <View style={pagado ? S.saldoFinalOk : S.saldoFinal}>
              <Text style={S.saldoText}>{pagado ? 'Proyecto pagado' : 'Saldo a pagar'}</Text>
              <Text style={S.saldoText}>{clp(Math.max(0, p.saldo))}</Text>
            </View>
            {p.saldo < 0 && <Text style={S.nota}>Saldo a favor del cliente: {clp(-p.saldo)}</Text>}
          </View>
        </View>

        {/* Datos bancarios / contacto */}
        {!pagado && (
          <View style={S.bottom} wrap={false}>
            <View style={S.bottomCol}>
              <Text style={S.colTitle}>Datos bancarios para transferencia</Text>
              {[
                ['Nombre cuenta', 'Biznexus Group SPA'],
                ['RUT',           EMPRESA.rut],
                ['Banco',         'Banco De Chile'],
                ['Tipo',          'Cuenta Corriente'],
                ['N° cuenta',     '4020957900'],
                ['Mail',          'danilo.canessa@mercadoenergy.cl'],
              ].map(([label, value]) => (
                <View key={label} style={S.bRow}>
                  <Text style={S.bLabel}>{label}:</Text>
                  <Text style={S.bValue}>{value}</Text>
                </View>
              ))}
            </View>
            <View style={S.bottomCol}>
              <Text style={S.colTitle}>Consultas</Text>
              <Text style={S.bText}>
                Ante cualquier duda sobre este estado de cuenta, escríbenos a {EMPRESA.email} o al {EMPRESA.telefono}.
              </Text>
            </View>
          </View>
        )}

        <View style={S.footer} fixed>
          <Text style={S.footerText}>{EMPRESA.razonSocial} · RUT {EMPRESA.rut} · {EMPRESA.web}</Text>
          <Text style={S.footerText} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
