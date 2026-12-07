// src/lib/pdf/monthly-report.ts
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

import type { JobProfile, Shift, SickLeavePeriod, UserTaxSettings } from '../../db/schema.js';
import type { MonthlySummary } from '../../modules/summaries/summaries.service.js';

export interface DataExportPayload {
  exportedAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string;
    isPremium: boolean;
    monthlySalaryGoal: number | null;
    healthConsentAt: string | null;
    acceptedTermsAt: string | null;
    termsVersion: string | null;
    marketingEmailsOptOutAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  jobProfiles: JobProfile[];
  shifts: Shift[];
  sickLeavePeriods: SickLeavePeriod[];
  taxSettings: UserTaxSettings | null;
}

function kronor(ore: number | null | undefined): string {
  if (ore == null) return '-';
  return `${(ore / 100).toFixed(2)} kr`;
}

/** Helvetica WinAnsi saknar å/ä/ö — ASCII-ersättning i PDF-text. */
function pdfSafe(text: string): string {
  return text.replace(/[åä]/gi, 'a').replace(/ö/gi, 'o').replace(/–/g, '-').replace(/—/g, '-');
}

function formatDate(value: Date | string | null | undefined): string {
  if (value == null) return '-';
  if (typeof value === 'string') return value.slice(0, 19).replace('T', ' ');
  return value.toISOString().slice(0, 19).replace('T', ' ');
}

interface PdfWriter {
  line: (text: string, size?: number, useBold?: boolean) => void;
  gap: (px?: number) => void;
  save: () => Promise<Uint8Array>;
}

async function createPdfWriter(): Promise<PdfWriter> {
  const doc = await PDFDocument.create();
  const font: PDFFont = await doc.embedFont(StandardFonts.Helvetica);
  const bold: PDFFont = await doc.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = doc.addPage([595, 842]);
  let y = 800;
  const left = 50;

  const ensureSpace = (needed: number): void => {
    if (y >= needed) return;
    page = doc.addPage([595, 842]);
    y = 800;
  };

  return {
    line(text: string, size = 11, useBold = false): void {
      ensureSpace(size + 8);
      page.drawText(pdfSafe(text), {
        x: left,
        y,
        size,
        font: useBold ? bold : font,
        color: rgb(0.1, 0.1, 0.1),
      });
      y -= size + 6;
    },
    gap(px = 8): void {
      y -= px;
    },
    save: () => doc.save(),
  };
}

export async function buildMonthlySummaryPdf(
  summary: MonthlySummary,
  opts: { userLabel: string; monthLabel: string },
): Promise<Uint8Array> {
  const pdf = await createPdfWriter();

  pdf.line('Shiftkit - Manadsrapport', 18, true);
  pdf.line(opts.userLabel, 11);
  pdf.line(opts.monthLabel, 11);
  pdf.gap();

  pdf.line(`Pass: ${summary.shiftCount}`);
  pdf.line(`Timmar: ${(summary.workedMinutes / 60).toFixed(1)} h`);
  pdf.line(`Brutto: ${kronor(summary.grossOre)}`);
  pdf.line(`OB: ${kronor(summary.obOre)}`);
  if (summary.sickPayOre > 0) {
    pdf.line(`Sjuklon: ${kronor(summary.sickPayOre)}`);
  }
  pdf.line(`Skatt (${summary.taxMode}): ${kronor(summary.taxOre)}`);
  pdf.line(`Netto: ${kronor(summary.netOre)}`, 12, true);

  if (summary.goalOre != null) {
    pdf.gap(6);
    pdf.line(`Lonemal: ${kronor(summary.goalOre)} (${summary.goalProgressPercent} %)`);
    if (summary.goalRemainingOre != null && summary.goalRemainingOre > 0) {
      const hoursLabel =
        summary.hoursToGoalEstimate != null
          ? `ca ${summary.hoursToGoalEstimate} h kvar`
          : 'timmar kvar: okant';
      pdf.line(`Kvar till mal: ${kronor(summary.goalRemainingOre)} (${hoursLabel})`, 10);
    } else if (summary.goalRemainingOre === 0) {
      pdf.line('Malet ar natt for perioden', 10);
    }
  }

  pdf.gap(12);
  pdf.line('Per jobbprofil', 13, true);
  for (const p of summary.byJobProfile) {
    pdf.line(
      `${p.name}: ${p.shiftCount} pass, ${(p.workedMinutes / 60).toFixed(1)} h, brutto ${kronor(p.grossOre)}, netto ${kronor(p.netOre)}`,
      9,
    );
  }

  if (summary.sickLeave.length > 0) {
    pdf.gap(10);
    pdf.line('Sjukanmalan', 13, true);
    for (const s of summary.sickLeave) {
      pdf.line(
        `${s.startDate}-${s.endDate} (${s.profileName}): karens ${s.karensdag ?? '-'}, ${kronor(s.sickPayOre)}`,
        9,
      );
    }
  }

  return pdf.save();
}

export async function buildDataExportPdf(payload: DataExportPayload): Promise<Uint8Array> {
  const pdf = await createPdfWriter();

  pdf.line('Shiftkit - Personuppgiftsexport (GDPR)', 16, true);
  pdf.line(`Exporterad: ${formatDate(payload.exportedAt)}`, 10);
  pdf.gap(4);

  pdf.gap(8);
  pdf.line('Konto', 13, true);
  const u = payload.user;
  pdf.line(`Namn: ${u.firstName}${u.lastName ? ` ${u.lastName}` : ''}`);
  pdf.line(`E-post: ${u.email}`);
  pdf.line(`Anvandar-ID: ${u.id}`, 9);
  pdf.line(`Premium: ${u.isPremium ? 'ja' : 'nej'}`);
  pdf.line(`Lonemal: ${u.monthlySalaryGoal != null ? kronor(u.monthlySalaryGoal) : '-'}`);
  pdf.line(`Halsosamtycke: ${u.healthConsentAt ? formatDate(u.healthConsentAt) : 'nej'}`);
  pdf.line(`Villkor accepterade: ${u.acceptedTermsAt ? formatDate(u.acceptedTermsAt) : '-'}`);
  pdf.line(`Villkorsversion: ${u.termsVersion ?? '-'}`);
  pdf.line(
    `Marknadsmejl: ${u.marketingEmailsOptOutAt ? `avregistrerad ${formatDate(u.marketingEmailsOptOutAt)}` : 'ja'}`,
  );
  pdf.line(`Skapat: ${formatDate(u.createdAt)}`);
  pdf.line(`Uppdaterat: ${formatDate(u.updatedAt)}`);

  pdf.gap(8);
  pdf.line(`Jobbprofiler (${payload.jobProfiles.length})`, 13, true);
  if (payload.jobProfiles.length === 0) {
    pdf.line('Inga jobbprofiler.');
  } else {
    for (const p of payload.jobProfiles) {
      pdf.line(
        `${p.name} | ${kronor(p.hourlyWage)}/h | skatt ${p.taxRate ?? '-'}% | ${p.employerName ?? '-'} | ${p.archivedAt ? 'arkiverad' : 'aktiv'}`,
        9,
      );
    }
  }

  pdf.gap(8);
  pdf.line(`Pass (${payload.shifts.length})`, 13, true);
  if (payload.shifts.length === 0) {
    pdf.line('Inga pass.');
  } else {
    for (const s of payload.shifts) {
      pdf.line(
        `${formatDate(s.startAt)} - ${formatDate(s.endAt)} | rast ${s.breakMinutes} min | bas ${kronor(s.baseOre)} | OB ${kronor(s.obOre)}`,
        8,
      );
    }
  }

  pdf.gap(8);
  pdf.line(`Sjukperioder (${payload.sickLeavePeriods.length})`, 13, true);
  if (payload.sickLeavePeriods.length === 0) {
    pdf.line('Inga sjukperioder.');
  } else {
    for (const s of payload.sickLeavePeriods) {
      pdf.line(`${s.startDate} - ${s.endDate}${s.notes ? ` | ${s.notes}` : ''}`, 9);
    }
  }

  pdf.gap(8);
  pdf.line('Skatteinstallningar', 13, true);
  if (!payload.taxSettings) {
    pdf.line('Inga sparade skatteinstallningar.');
  } else {
    const t = payload.taxSettings;
    pdf.line(
      `Ar ${t.taxYear} | tabell ${t.tableNumber} | kolumn ${t.columnNumber} | dagtyp ${t.dayType}`,
    );
  }

  return pdf.save();
}
