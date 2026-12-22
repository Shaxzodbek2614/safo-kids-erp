import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { jsPDF } from "jspdf";
import { autoTable, type CellInput, type Styles } from "jspdf-autotable";
import { date } from "@/lib/format";
import { todayIso } from "@/lib/today";

const MARGIN = 14;
const BRAND: [number, number, number] = [0, 115, 215];
const INK: [number, number, number] = [23, 32, 44];
const MUTED: [number, number, number] = [100, 112, 128];

// The built-in PDF fonts lack the Uzbek ʻ and ʼ, so the report carries its own.
// Each path is written out whole, so the build copies these files and nothing else.
const base64 = (file: string) => readFileSync(file).toString("base64");
let assets: { regular: string; bold: string; logo: string } | null = null;
const load = () =>
  (assets ??= {
    regular: base64(path.join(process.cwd(), "src/assets/fonts/DejaVuSansCondensed.ttf")),
    bold: base64(path.join(process.cwd(), "src/assets/fonts/DejaVuSansCondensed-Bold.ttf")),
    logo: base64(path.join(process.cwd(), "public/logo-mark.png")),
  });

export interface ReportTable {
  /** `right` marks a column of numbers. */
  columns: { label: string; right?: boolean; width?: number }[];
  rows: string[][];
  total?: string[];
}

/** An A4 report: a letterhead on the first page, titled tables below, page numbers at the foot. */
export class ReportPdf {
  private doc: jsPDF;
  private y: number;

  constructor(
    private title: string,
    private period: string,
    orientation: "portrait" | "landscape" = "portrait",
  ) {
    const a = load();
    this.doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true });
    for (const [style, data] of [["normal", a.regular], ["bold", a.bold]] as const) {
      this.doc.addFileToVFS(`report-${style}.ttf`, data);
      this.doc.addFont(`report-${style}.ttf`, "Report", style);
    }
    this.doc.setProperties({ title: `${title} — ${period}`, author: "Safo Kids" });
    this.doc.addImage(a.logo, "PNG", MARGIN, 12, 13, 13);
    this.text("Safo Kids", MARGIN + 17, 18, 13, "bold");
    this.text(`Tayyorlangan sana: ${date(todayIso())}`, MARGIN + 17, 23.5, 8.5, "normal", MUTED);
    this.text(title, this.right, 18, 13, "bold", INK, "right");
    this.text(period, this.right, 23.5, 10, "normal", MUTED, "right");
    this.doc.setDrawColor(...BRAND).setLineWidth(0.6).line(MARGIN, 29, this.right, 29);
    this.y = 38;
  }

  private get right() {
    return this.doc.internal.pageSize.getWidth() - MARGIN;
  }
  private get bottom() {
    return this.doc.internal.pageSize.getHeight() - 16;
  }
  private text(s: string, x: number, y: number, size: number, style: "normal" | "bold" = "normal", color = INK, align: "left" | "right" = "left") {
    this.doc.setFont("Report", style).setFontSize(size).setTextColor(...color).text(s, x, y, { align });
  }

  newPage() {
    this.doc.addPage();
    this.y = 18;
  }

  note(s: string) {
    this.doc.setFont("Report", "normal").setFontSize(8.5).setTextColor(...MUTED);
    const lines = this.doc.splitTextToSize(s, this.right - MARGIN) as string[];
    this.doc.text(lines, MARGIN, this.y);
    this.y += lines.length * 4.2 + 4;
  }

  table(heading: string, t: ReportTable) {
    // A heading never stays alone at the foot of a page.
    if (this.y + 26 > this.bottom) this.newPage();
    this.text(heading, MARGIN, this.y, 11.5, "bold");
    const align = (i: number): Partial<Styles> => ({ halign: t.columns[i].right ? "right" : "left" });
    const line = (cells: string[]): CellInput[] => cells.map((content, i) => ({ content, styles: align(i) }));
    autoTable(this.doc, {
      startY: this.y + 3,
      margin: { left: MARGIN, right: MARGIN, top: 16, bottom: 16 },
      head: [line(t.columns.map((c) => c.label))],
      body: t.rows.length ? t.rows.map(line) : [[{ content: "Yozuv yoʻq", colSpan: t.columns.length, styles: { textColor: MUTED } }]],
      foot: t.total ? [line(t.total)] : undefined,
      showFoot: "lastPage",
      theme: "grid",
      rowPageBreak: "avoid",
      styles: { font: "Report", fontSize: 8.5, cellPadding: 1.8, textColor: INK, lineColor: [214, 221, 230], lineWidth: 0.15, valign: "middle" },
      headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [232, 241, 251], textColor: INK, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(t.columns.flatMap((c, i) => (c.width ? [[i, { cellWidth: c.width }]] : []))),
    });
    this.y = (this.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 11;
  }

  finish(): ArrayBuffer {
    const pages = this.doc.getNumberOfPages();
    const foot = this.doc.internal.pageSize.getHeight() - 8;
    for (let i = 1; i <= pages; i++) {
      this.doc.setPage(i);
      this.text(`Safo Kids · ${this.title} · ${this.period}`, MARGIN, foot, 8, "normal", MUTED);
      this.text(`${i} / ${pages}`, this.right, foot, 8, "normal", MUTED, "right");
    }
    return this.doc.output("arraybuffer");
  }
}
