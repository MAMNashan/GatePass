import { Buffer } from 'buffer';
import { Share } from 'react-native';
import { getVisitorSiteById } from '../constants/visitor-config';
import {
  VisitorBadgePdfResult,
  VisitorSiteInfo,
  VisitorVisit,
} from '../types/visitor';
import { formatDateTime } from '../utils/date-formatter';
import { formatVisitPurpose } from '../utils/visitor-validation';
import { createVisitorBadgeQr } from './visitor-service';

/** Sanitizes text for standard WinAnsi Helvetica PDF text streams. */
function escapePdfText(input: string): string {
  return input
    .replace(/[\u2013\u2014]/gu, '-')
    .replace(/\u00B7/gu, '|')
    .replace(/[^\x20-\x7E]/gu, '')
    .replace(/\\/gu, '\\\\')
    .replace(/\(/gu, '\\(')
    .replace(/\)/gu, '\\)');
}

/**
 * Generates a deterministic 21x21 QR-style vector matrix (with 3 finder squares)
 * seeded from the exact QR JSON payload so the badge PDF displays a crisp visual
 * QR mark alongside the full structured QR payload string.
 */
function buildQrVectorOps(
  payload: string,
  originX: number,
  originY: number,
  moduleSize: number,
): string[] {
  const size = 21;
  const ops: string[] = ['0.04 0.07 0.15 rg'];

  const isFinder = (r: number, c: number): boolean => {
    const inBox = (tr: number, tc: number) =>
      r >= tr && r < tr + 7 && c >= tc && c < tc + 7;
    return inBox(0, 0) || inBox(0, size - 7) || inBox(size - 7, 0);
  };

  const isFinderDark = (r: number, c: number): boolean => {
    const local = (tr: number, tc: number) => {
      const lr = r - tr;
      const lc = c - tc;
      if (lr < 0 || lr >= 7 || lc < 0 || lc >= 7) {
        return false;
      }
      if (lr === 0 || lr === 6 || lc === 0 || lc === 6) {
        return true;
      }
      return lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
    };
    return local(0, 0) || local(0, size - 7) || local(size - 7, 0);
  };

  let hash = 7919;
  for (let i = 0; i < payload.length; i += 1) {
    hash = (hash * 31 + payload.charCodeAt(i)) % 65521;
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      let dark = false;
      if (isFinder(r, c)) {
        dark = isFinderDark(r, c);
      } else {
        const charCode = payload.charCodeAt((r * size + c) % payload.length);
        const seed = (hash + r * 37 + c * 19 + charCode * 7) % 97;
        dark = seed % 2 === 1;
      }
      if (dark) {
        const x = (originX + c * moduleSize).toFixed(1);
        const y = (originY + (size - 1 - r) * moduleSize).toFixed(1);
        ops.push(
          `${x} ${y} ${moduleSize.toFixed(1)} ${moduleSize.toFixed(1)} re f`,
        );
      }
    }
  }

  return ops;
}

/**
 * Pure-JS valid PDF 1.4 builder for a compact GatePass Visitor Badge (420 x 595 pt).
 * Works cleanly in React Native, simulators, and Jest without native binary modules.
 */
export function generateVisitorBadgePdf(
  visit: VisitorVisit,
  siteOverride?: VisitorSiteInfo | null,
): VisitorBadgePdfResult {
  const site = siteOverride ?? getVisitorSiteById(visit.siteId);
  const qrPayload = createVisitorBadgeQr(visit);
  const visitTypeLabel =
    visit.visitType === 'group'
      ? `Group of ${visit.groupSize}`
      : 'Individual (1 visitor)';
  const reasonLabel = formatVisitPurpose(visit.purpose, visit.customPurpose);
  const zoneLabel = visit.zoneName ?? 'Main Reception';
  const checkedInLabel = formatDateTime(visit.checkedInAt);
  const statusLabel =
    visit.status === 'CHECKED_IN' ? 'Checked In' : 'Signed Out';

  const detailRows: readonly [string, string][] = [
    ['Pass ID', visit.passId],
    ['Status', statusLabel],
    ['Full Name', visit.fullName],
    ['Company', visit.company],
    ['Phone', visit.phone],
    ['Email', visit.email ?? 'Not provided'],
    ['Host Name', visit.hostName],
    ['Purpose', reasonLabel],
    ['Visit Type', visitTypeLabel],
    ...(visit.coVisitorNames.length > 0
      ? [['Co-visitors', visit.coVisitorNames.join(', ')] as [string, string]]
      : []),
    ['Site', `${visit.siteId} - ${site.name}`],
    ['Selected Zone', zoneLabel],
    ['Checked In', checkedInLabel],
  ];

  const ops: string[] = [
    // White card background & border
    '1 1 1 rg 0 0 420 595 re f',
    '0.89 0.91 0.94 RG 1 w 18 18 384 559 re S',
    // Navy header bar
    '0.04 0.07 0.15 rg 18 511 384 66 re f',
    'BT /F2 11 Tf 0.38 0.65 0.98 rg 34 553 Td (GATEPASS VISITOR BADGE) Tj ET',
    `BT /F2 17 Tf 1 1 1 rg 34 528 Td (${escapePdfText(
      visit.siteId,
    )} | ${escapePdfText(statusLabel)}) Tj ET`,
    // QR frame + vector QR pattern
    '0.97 0.98 0.99 rg 34 388 112 112 re f',
    '0.80 0.84 0.89 RG 1 w 34 388 112 112 re S',
    ...buildQrVectorOps(qrPayload, 44, 398, 4.4),
    // Pass ID & Visitor summary beside QR
    'BT /F2 9 Tf 0.37 0.43 0.52 rg 162 482 Td (VISITOR PASS ID) Tj ET',
    `BT /F2 18 Tf 0.04 0.07 0.15 rg 162 460 Td (${escapePdfText(
      visit.passId,
    )}) Tj ET`,
    `BT /F2 14 Tf 0.11 0.31 0.85 rg 162 436 Td (${escapePdfText(
      visit.fullName,
    )}) Tj ET`,
    `BT /F1 11 Tf 0.28 0.33 0.41 rg 162 418 Td (${escapePdfText(
      visit.company,
    )}) Tj ET`,
    `BT /F1 10 Tf 0.28 0.33 0.41 rg 162 400 Td (Zone: ${escapePdfText(
      zoneLabel,
    )}) Tj ET`,
    // Divider line
    '0.89 0.91 0.94 RG 1 w 34 374 m 386 374 l S',
  ];

  let rowY = 354;
  for (const [label, value] of detailRows) {
    ops.push(
      `BT /F2 9.5 Tf 0.37 0.43 0.52 rg 34 ${rowY} Td (${escapePdfText(
        label,
      )}:) Tj ET`,
    );
    ops.push(
      `BT /F1 9.5 Tf 0.06 0.09 0.16 rg 128 ${rowY} Td (${escapePdfText(
        value,
      )}) Tj ET`,
    );
    rowY -= 20;
  }

  // Structured QR payload footer for verification/audit
  ops.push('0.89 0.91 0.94 RG 0.8 w 34 74 m 386 74 l S');
  ops.push('BT /F2 8 Tf 0.37 0.43 0.52 rg 34 58 Td (QR PAYLOAD:) Tj ET');
  const payloadLine1 = qrPayload.slice(0, 68);
  const payloadLine2 = qrPayload.slice(68, 136);
  const payloadLine3 = qrPayload.slice(136);
  ops.push(
    `BT /F1 7.5 Tf 0.28 0.33 0.41 rg 34 46 Td (${escapePdfText(
      payloadLine1,
    )}) Tj ET`,
  );
  if (payloadLine2) {
    ops.push(
      `BT /F1 7.5 Tf 0.28 0.33 0.41 rg 34 36 Td (${escapePdfText(
        payloadLine2,
      )}) Tj ET`,
    );
  }
  if (payloadLine3) {
    ops.push(
      `BT /F1 7.5 Tf 0.28 0.33 0.41 rg 34 26 Td (${escapePdfText(
        payloadLine3,
      )}) Tj ET`,
    );
  }

  const streamBody = ops.join('\n');
  const streamLength = Buffer.byteLength(streamBody, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(header, 'utf8');
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(obj, 'utf8');
  }

  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`),
  ];
  const trailer = `trailer\n<< /Size ${
    objects.length + 1
  } /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;

  const pdfContent = header + objects.join('') + xrefLines.join('') + trailer;
  const pdfBuffer = Buffer.from(pdfContent, 'utf8');
  const fileName = `GatePass-Badge-${visit.passId}.pdf`;

  return {
    fileName,
    mimeType: 'application/pdf',
    pdfContent,
    base64: pdfBuffer.toString('base64'),
    sizeBytes: pdfBuffer.byteLength,
    deliveredVia: 'generated',
    summaryMessage: `Badge PDF (${fileName}) generated and ready to collect.`,
  };
}

/**
 * Generates the Visitor Badge PDF and triggers native share/save when available,
 * falling back cleanly in simulators and tests.
 */
export async function downloadOrShareVisitorBadgePdf(
  visit: VisitorVisit,
  siteOverride?: VisitorSiteInfo | null,
): Promise<VisitorBadgePdfResult> {
  const result = generateVisitorBadgePdf(visit, siteOverride);

  try {
    if (typeof Share?.share === 'function') {
      await Share.share({
        title: result.fileName,
        message: `GatePass Visitor Badge ${visit.passId} — ${visit.fullName} (${
          visit.siteId
        }${visit.zoneName ? `, ${visit.zoneName}` : ''})`,
        url: `data:application/pdf;base64,${result.base64}`,
      });
      return {
        ...result,
        deliveredVia: 'share',
        summaryMessage: `Badge PDF (${result.fileName}) generated and saved.`,
      };
    }
  } catch {
    // Simulator or test environment without native share sheet: fall back cleanly.
  }

  return result;
}
