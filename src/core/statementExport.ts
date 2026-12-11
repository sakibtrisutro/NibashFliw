import { formatDateBn, formatTaka } from './format';
import type { AppLanguage } from './types';

export interface StatementLine {
  label: string;
  amountPaisa: number;
  kind?: 'charge' | 'paid' | 'remaining' | 'advance' | 'deposit';
}

export interface StatementCardData {
  lang: AppLanguage;
  propertyOrLoanLabel: string; // Building name + unit OR "ব্যক্তিগত লোন"
  personName: string;
  periodLabel: string;
  generatedDateIso: string;
  lines: StatementLine[];
  closingSentence: string;
  filePrefix: string;
}

/**
 * Renders the calm card-back statement onto a crisp high-DPI canvas.
 * Never includes NID, thumbnails, file paths, or internal IDs.
 */
export function renderStatementCanvas(data: StatementCardData): HTMLCanvasElement {
  const width = 900;
  const lineHeight = 56;
  const height = 480 + data.lines.length * lineHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  // Ivory desk mat
  ctx.fillStyle = '#F3F0E8';
  ctx.fillRect(0, 0, width, height);

  // White physical card surface
  const pad = 36;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(pad, pad, cardW, cardH, 24);
  ctx.fill();

  ctx.strokeStyle = '#234C46';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top teal rule + brand + gold seal mark (gold ONLY on the small back mark)
  ctx.fillStyle = '#234C46';
  ctx.font = '700 28px "Noto Sans Bengali", sans-serif';
  ctx.fillText('নিবাস ফ্লো', pad + 40, pad + 64);

  // Small muted gold mark on card back
  ctx.fillStyle = '#B89A62';
  ctx.beginPath();
  ctx.arc(width - pad - 54, pad + 54, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#525B57';
  ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${data.lang === 'bn' ? 'তারিখ:' : 'Date:'} ${formatDateBn(data.generatedDateIso, data.lang)}`,
    width - pad - 80,
    pad + 60,
  );
  ctx.textAlign = 'left';

  // Divider
  ctx.strokeStyle = 'rgba(35, 76, 70, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad + 40, pad + 92);
  ctx.lineTo(width - pad - 40, pad + 92);
  ctx.stroke();

  // Building / Loan subtitle
  ctx.fillStyle = '#525B57';
  ctx.font = '500 20px "Noto Sans Bengali", sans-serif';
  ctx.fillText(data.propertyOrLoanLabel, pad + 40, pad + 136);

  // Person name
  ctx.fillStyle = '#252A28';
  ctx.font = '700 34px "Noto Sans Bengali", sans-serif';
  ctx.fillText(data.personName, pad + 40, pad + 184);

  // Period
  ctx.fillStyle = '#234C46';
  ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
  ctx.fillText(data.periodLabel, pad + 40, pad + 220);

  // Money lines
  let y = pad + 280;
  for (const line of data.lines) {
    ctx.strokeStyle = 'rgba(37, 42, 40, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad + 40, y - 34);
    ctx.lineTo(width - pad - 40, y - 34);
    ctx.stroke();

    ctx.fillStyle = line.kind === 'paid' ? '#234C46' : '#252A28';
    ctx.font = '500 22px "Noto Sans Bengali", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(line.label, pad + 40, y);

    ctx.font = '700 24px "Noto Sans Bengali", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(formatTaka(line.amountPaisa), width - pad - 40, y);

    y += lineHeight;
  }

  // Closing summary box
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F3F0E8';
  ctx.beginPath();
  ctx.roundRect(pad + 40, y - 10, cardW - 80, 74, 14);
  ctx.fill();

  ctx.fillStyle = '#252A28';
  ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
  ctx.fillText(data.closingSentence, pad + 62, y + 34);

  return canvas;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportStatementPng(data: StatementCardData): Promise<void> {
  const canvas = renderStatementCanvas(data);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG তৈরি করা যায়নি');

  const safePrefix = data.filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `NibashFlow_${safePrefix}_${data.generatedDateIso}.png`;

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'নিবাস ফ্লো — হিসাব',
        });
        return;
      } catch {
        // User cancelled share or share unsupported in headless -> fallback to download
      }
    }
  }
  triggerDownload(blob, filename);
}

/**
 * Generates a single-page PDF 1.4 wrapping the rendered high-DPI JPEG image.
 * Works 100% offline with full Bengali glyphs intact.
 */
export async function exportStatementPdf(data: StatementCardData): Promise<void> {
  const canvas = renderStatementCanvas(data);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const base64 = jpegDataUrl.split(',')[1];
  const binStr = atob(base64);
  const imgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    imgBytes[i] = binStr.charCodeAt(i);
  }

  const pageW = 595; // A4 width pt
  const margin = 36;
  const drawW = pageW - margin * 2;
  const drawH = Math.round((canvas.height / canvas.width) * drawW);
  const pageH = Math.max(420, drawH + margin * 2);

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  pushStr('%PDF-1.4\n');

  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );

  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`,
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${drawW} 0 0 ${drawH} ${margin} ${margin} cm\n/Im0 Do\nQ\n`;
  offsets.push(cursor);
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`,
  );

  const xrefStart = cursor;
  pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`,
  );

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const pdfBytes = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    pdfBytes.set(c, pos);
    pos += c.length;
  }

  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const safePrefix = data.filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(blob, `NibashFlow_${safePrefix}_${data.generatedDateIso}.pdf`);
}

export function exportStatementCsv(data: StatementCardData): void {
  const rows = [
    ['নিবাস ফ্লো', data.propertyOrLoanLabel],
    ['নাম', data.personName],
    ['সময়কাল', data.periodLabel],
    ['তারিখ', data.generatedDateIso],
    [],
    ['বিবরণ', 'টাকা (৳)'],
    ...data.lines.map((l) => [l.label, (l.amountPaisa / 100).toFixed(2)]),
    [],
    ['মন্তব্য', data.closingSentence],
  ];

  const csvContent =
    '\uFEFF' +
    rows
      .map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','),
      )
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const safePrefix = data.filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(blob, `NibashFlow_${safePrefix}_${data.generatedDateIso}.csv`);
}

