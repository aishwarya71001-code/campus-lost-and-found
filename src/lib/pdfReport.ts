import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface AnalyticsPdfPayload {
  summary: {
    totalStudents: number;
    pendingClaims: number;
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    totalReturns: number;
    averageMatchScore: number;
    recoveryRate: number;
    geminiMatches: number;
    fallbackMatches: number;
  };
  topLostCategories: Array<{ category: string; lost: number; found: number }>;
  byLocation: Array<{ location: string; lost: number; found: number; total: number }>;
  monthly: Array<{ month: string; lost: number; found: number; returned: number }>;
}

function drawBarChart(
  doc: jsPDF,
  title: string,
  x: number,
  y: number,
  width: number,
  height: number,
  labels: string[],
  series: Array<{ name: string; values: number[]; color: [number, number, number] }>,
) {
  // Card outline
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(x, y, width, height, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + 5, y + 7);

  // Legend
  let lx = x + width - 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  for (let s = series.length - 1; s >= 0; s--) {
    const ser = series[s]!;
    const tw = doc.getTextWidth(ser.name);
    lx -= tw;
    doc.setTextColor(71, 85, 105);
    doc.text(ser.name, lx, y + 7);
    lx -= 4.5;
    doc.setFillColor(ser.color[0], ser.color[1], ser.color[2]);
    doc.rect(lx, y + 4.6, 3, 2.5, 'F');
    lx -= 5;
  }

  const plotX = x + 10;
  const plotY = y + 13;
  const plotW = width - 16;
  const plotH = height - 24;

  const maxVal = Math.max(
    1,
    ...series.flatMap((s) => s.values),
  );

  // Baseline + grid
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);
  doc.line(plotX, plotY + plotH / 2, plotX + plotW, plotY + plotH / 2);

  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(String(maxVal), plotX - 1.5, plotY + 2, { align: 'right' });
  doc.text('0', plotX - 1.5, plotY + plotH + 1, { align: 'right' });

  const count = Math.max(1, labels.length);
  const groupW = plotW / count;
  const barW = Math.min(8, (groupW * 0.72) / series.length);

  labels.forEach((lbl, i) => {
    const totalBarsW = barW * series.length + (series.length - 1) * 1.2;
    const gx = plotX + i * groupW + (groupW - totalBarsW) / 2;

    series.forEach((ser, sIdx) => {
      const val = ser.values[i] ?? 0;
      const bh = (val / maxVal) * (plotH - 2);
      const bx = gx + sIdx * (barW + 1.2);
      const by = plotY + plotH - bh;
      doc.setFillColor(ser.color[0], ser.color[1], ser.color[2]);
      if (bh > 0.3) {
        doc.rect(bx, by, barW, bh, 'F');
      }
    });

    const shortLbl = lbl.length > 10 ? lbl.slice(0, 9) + '…' : lbl;
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(shortLbl, plotX + i * groupW + groupW / 2, plotY + plotH + 5, {
      align: 'center',
    });
  });
}

export function generateAnalyticsPdf(data: AnalyticsPdfPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Navy Banner Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 28, pageW, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('CampusFind — Analytics Report', 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(186, 230, 253);
  doc.text(
    `AI-Powered Lost & Found Management System · Generated ${new Date().toLocaleString('en-IN')}`,
    14,
    21,
  );

  // KPI Summary Table
  autoTable(doc, {
    startY: 36,
    head: [['Metric', 'Count', 'Metric', 'Value']],
    body: [
      ['Registered Students', String(data.summary.totalStudents), 'AI Matches Generated', String(data.summary.totalMatches)],
      ['Lost Item Reports', String(data.summary.totalLost), 'Average Match Score', `${data.summary.averageMatchScore}%`],
      ['Found Item Reports', String(data.summary.totalFound), 'Successfully Returned', String(data.summary.totalReturns)],
      ['Pending Claims', String(data.summary.pendingClaims), 'Overall Recovery Rate', `${data.summary.recoveryRate}%`],
      ['Gemini AI Matches', String(data.summary.geminiMatches), 'Similarity Fallback', String(data.summary.fallbackMatches)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Embedded Vector Chart 1: 6-Month Statistics
  drawBarChart(
    doc,
    '6-Month Activity Statistics (Lost / Found / Returned)',
    14,
    afterKpiY,
    pageW - 28,
    54,
    data.monthly.map((m) => m.month),
    [
      { name: 'Lost', values: data.monthly.map((m) => m.lost), color: [217, 119, 6] },
      { name: 'Found', values: data.monthly.map((m) => m.found), color: [2, 132, 199] },
      { name: 'Returned', values: data.monthly.map((m) => m.returned), color: [5, 150, 105] },
    ],
  );

  // Embedded Vector Chart 2: Commonly Lost Categories
  const topCats = data.topLostCategories.slice(0, 6);
  drawBarChart(
    doc,
    'Commonly Lost Item Categories (Top 6)',
    14,
    afterKpiY + 60,
    pageW - 28,
    52,
    topCats.map((c) => c.category),
    [
      { name: 'Lost', values: topCats.map((c) => c.lost), color: [15, 23, 42] },
      { name: 'Found', values: topCats.map((c) => c.found), color: [2, 132, 199] },
    ],
  );

  // Embedded Vector Chart 3: Location Analytics
  const topLocs = data.byLocation.slice(0, 6);
  drawBarChart(
    doc,
    'Campus Location Breakdown (Lost vs Found)',
    14,
    afterKpiY + 118,
    pageW - 28,
    52,
    topLocs.map((l) => l.location),
    [
      { name: 'Lost', values: topLocs.map((l) => l.lost), color: [217, 119, 6] },
      { name: 'Found', values: topLocs.map((l) => l.found), color: [2, 132, 199] },
    ],
  );

  // Page 2: Detailed Data Tables
  doc.addPage();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 14, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('CampusFind — Detailed Analytics Tables', 14, 9.5);

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Monthly Breakdown (Last 6 Months)', 14, 24);
  autoTable(doc, {
    startY: 27,
    head: [['Month', 'Lost', 'Found', 'Returned']],
    body: data.monthly.map((m) => [m.month, String(m.lost), String(m.found), String(m.returned)]),
    theme: 'striped',
    headStyles: { fillColor: [2, 132, 199], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  const afterMonthlyY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Category Frequency', 14, afterMonthlyY);
  autoTable(doc, {
    startY: afterMonthlyY + 3,
    head: [['Category', 'Lost Reports', 'Found Reports', 'Total']],
    body: data.topLostCategories.map((c) => [
      c.category,
      String(c.lost),
      String(c.found),
      String(c.lost + c.found),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  const afterCatY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Campus Location Statistics', 14, afterCatY);
  autoTable(doc, {
    startY: afterCatY + 3,
    head: [['Location', 'Lost Reports', 'Found Reports', 'Total']],
    body: data.byLocation.map((l) => [
      l.location,
      String(l.lost),
      String(l.found),
      String(l.total),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  // Footer page numbers
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `CampusFind Official Report · Live PostgreSQL Data · Page ${p} of ${pages}`,
      pageW / 2,
      290,
      { align: 'center' },
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`campusfind-analytics-${stamp}.pdf`);
}
