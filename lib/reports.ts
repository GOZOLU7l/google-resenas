// Reportes por empresa en PDF y Excel (.xlsx). Solo incluyen datos de primera parte y métricas propias:
// NO se exportan reseñas ni agregados de Google Business Profile (su política limita el uso y la redistribución).
import { zipSync, strToU8 } from 'fflate';
import type { CompanyStats } from '../components/StatsView';
import type { Feedback } from '../types';

export interface AiSummary {
  summary?: string;
  themes?: { name: string; sentiment: string; mentions: number }[];
  complaints?: { text: string }[];
  strengths?: { text: string }[];
  suggestions?: string[];
  period_days: number;
}

export interface ReportData {
  companyName: string;
  generatedAt: Date;
  stats: CompanyStats;
  feedback: Feedback[];
  posters: { name: string; status: string; updated: string }[];
  ai?: AiSummary | null;
}

// ───────────── Excel (.xlsx mínimo, con cadenas en línea) ─────────────

type Cell = string | number | null;
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i: number) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

function sheetXml(rows: Cell[][], widths: number[]) {
  const body = rows
    .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      if (v === null || v === '') return '';
      const ref = `${colName(ci)}${ri + 1}`;
      return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
    }).join('')}</row>`)
    .join('');
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${body}</sheetData></worksheet>`;
}

export function buildXlsx(sheets: { name: string; rows: Cell[][]; widths?: number[] }[]): Blob {
  const names = sheets.map((s) => esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s.rows, s.widths ?? [])); });
  return new Blob([zipSync(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const dt = (s: string) => new Date(s).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });

export function reportSheets(d: ReportData) {
  const s = d.stats;
  const summary: Cell[][] = [
    [`Reporte de reputación · ${d.companyName}`],
    [`Generado el ${d.generatedAt.toLocaleString('es')}`],
    [],
    ['Indicador', 'Valor'],
    ['Comentarios propios con consentimiento', s.feedback_total],
    ['Puntuación media (comentarios propios)', s.feedback_avg ? Number(s.feedback_avg) : null],
    ['1 estrella', s.feedback_dist['1']], ['2 estrellas', s.feedback_dist['2']], ['3 estrellas', s.feedback_dist['3']], ['4 estrellas', s.feedback_dist['4']], ['5 estrellas', s.feedback_dist['5']],
    ['Sentimiento orientativo · positivo (4-5)', s.sentiment.positive], ['Sentimiento orientativo · neutro (3)', s.sentiment.neutral], ['Sentimiento orientativo · negativo (1-2)', s.sentiment.negative],
    ['Aperturas del enlace (total)', s.scans_total], ['Aperturas últimos 30 días', s.scans_30d], ['Aperturas por QR', s.scans_qr], ['Aperturas por NFC', s.scans_nfc],
    ['Carteles', s.posters], ['Etiquetas NFC', s.nfc_tags],
    [],
    ['Nota', 'Abrir el enlace del QR/NFC no equivale a publicar una reseña. Las reseñas de Google no se incluyen en este reporte.'],
  ];
  const sheets = [
    { name: 'Resumen', rows: summary, widths: [46, 60] },
    { name: 'Comentarios', rows: [['Fecha', 'Puntuación', 'Cliente', 'Comentario', 'Origen'] as Cell[], ...d.feedback.map((f) => [dt(f.created_at), f.rating, f.customer_name ?? 'Anónimo', f.comment, f.source === 'form' ? 'Formulario' : 'Manual'] as Cell[])], widths: [18, 11, 20, 80, 12] },
    { name: 'Aperturas por día', rows: [['Fecha', 'QR', 'NFC'] as Cell[], ...s.scans_by_day.map((x) => [x.day, x.qr + x.link, x.nfc] as Cell[])], widths: [14, 8, 8] },
    { name: 'Carteles', rows: [['Nombre', 'Estado', 'Última edición'] as Cell[], ...d.posters.map((p) => [p.name, p.status, p.updated] as Cell[])], widths: [40, 12, 20] },
    { name: 'Evolución semanal', rows: [['Semana', 'Promedio', 'Comentarios'] as Cell[], ...s.feedback_by_week.map((w) => [w.week, Number(w.avg), w.n] as Cell[])], widths: [14, 10, 12] },
  ];
  if (d.ai) {
    const a = d.ai;
    const rows: Cell[][] = [[`Análisis de IA · últimos ${a.period_days} días (interpretación, no dato verificado)`], [a.summary ?? ''], [], ['Temas', 'Sentimiento', 'Menciones']];
    a.themes?.forEach((t) => rows.push([t.name, t.sentiment, t.mentions]));
    rows.push([], ['Quejas recurrentes']);
    a.complaints?.forEach((c) => rows.push([c.text]));
    rows.push([], ['Fortalezas']);
    a.strengths?.forEach((c) => rows.push([c.text]));
    rows.push([], ['Sugerencias propuestas']);
    a.suggestions?.forEach((c) => rows.push([c]));
    sheets.push({ name: 'Análisis IA', rows, widths: [70, 14, 12] });
  }
  return sheets;
}

// ───────────── PDF ─────────────

export async function buildPdf(d: ReportData): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16, TW = W - M * 2;
  let y = M;
  const ensure = (h: number) => {
    if (y + h > 285) { doc.addPage(); y = M; }
  };
  const h1 = (t: string) => { ensure(14); doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(15, 23, 42).text(t, M, y); y += 8; };
  const h2 = (t: string) => { ensure(12); y += 3; doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(79, 70, 229).text(t, M, y); y += 6; };
  const p = (t: string, size = 10, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont('helvetica', 'normal').setFontSize(size).setTextColor(...color);
    for (const line of doc.splitTextToSize(t, TW) as string[]) { ensure(5); doc.text(line, M, y); y += size * 0.45; }
    y += 1.5;
  };
  const row = (a: string, b: string) => { ensure(6); doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(51, 65, 85).text(a, M, y); doc.setFont('helvetica', 'bold').setTextColor(15, 23, 42).text(b, M + 105, y); y += 5.5; };

  h1(`Reporte de reputación · ${d.companyName}`);
  p(`Generado el ${d.generatedAt.toLocaleString('es')}`, 9, [100, 116, 139]);

  const s = d.stats;
  h2('Comentarios propios');
  row('Comentarios con consentimiento', String(s.feedback_total));
  row('Puntuación media', s.feedback_avg ? `${Number(s.feedback_avg).toFixed(2)} / 5` : 'sin datos');
  for (const n of [5, 4, 3, 2, 1]) row(`${n} estrella${n === 1 ? '' : 's'}`, String(s.feedback_dist[String(n) as '1'] ?? 0));
  row('Sentimiento orientativo (por puntuación)', `positivo ${s.sentiment.positive} / neutro ${s.sentiment.neutral} / negativo ${s.sentiment.negative}`);

  h2('Actividad del QR y NFC');
  row('Aperturas del enlace (total)', String(s.scans_total));
  row('Últimos 30 días', String(s.scans_30d));
  row('Por QR / por NFC', `${s.scans_qr} / ${s.scans_nfc}`);
  row('Carteles / etiquetas NFC', `${s.posters} / ${s.nfc_tags}`);
  p('Abrir el enlace no equivale a publicar una reseña en Google.', 8.5, [100, 116, 139]);

  if (d.posters.length) {
    h2('Carteles');
    d.posters.slice(0, 20).forEach((x) => row(x.name.slice(0, 48), `${x.status} · ${x.updated}`));
  }

  if (d.ai) {
    h2(`Análisis de IA · últimos ${d.ai.period_days} días`);
    p('Interpretación generada por IA a partir de comentarios propios. No es un dato verificado.', 8.5, [100, 116, 139]);
    if (d.ai.summary) p(d.ai.summary);
    const list = (title: string, items?: string[]) => { if (items?.length) { p(title, 10, [15, 23, 42]); items.forEach((i) => p(`• ${i}`)); } };
    list('Temas', d.ai.themes?.map((t) => `${t.name} (${t.sentiment}, ${t.mentions} mención/es)`));
    list('Quejas recurrentes', d.ai.complaints?.map((c) => c.text));
    list('Fortalezas', d.ai.strengths?.map((c) => c.text));
    list('Recomendaciones propuestas', d.ai.suggestions);
  }

  h2(`Comentarios recientes (${Math.min(d.feedback.length, 25)} de ${s.feedback_total})`);
  if (!d.feedback.length) p('Aún no hay comentarios.');
  d.feedback.slice(0, 25).forEach((f) => {
    p(`${f.rating}/5 · ${f.customer_name || 'Anónimo'} · ${dt(f.created_at)}`, 9, [15, 23, 42]);
    if (f.comment) p(f.comment.slice(0, 500), 9);
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(148, 163, 184).text(`ReseñaTap · ${d.companyName} · página ${i} de ${pages}`, M, 292);
  }
  return doc.output('blob');
}
