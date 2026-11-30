import { jsPDF } from "jspdf";
import type { PaymentRecord } from "./payments-api";

const money = new Intl.NumberFormat("en-LK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const issuedFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", hour12: true,
});

export function createPaymentReceipt(payment: PaymentRecord, method: string, vehicleType: string) {
  if (!payment.isPaid || !payment.orderNumber || !Number.isFinite(payment.discountedTotalAmount)) {
    throw new Error("Missing paid order details.");
  }

  const width = 80;
  const margin = 4;
  const right = width - margin;
  const contentWidth = right - margin;
  const lineHeight = 4.2;
  const fieldLabelWidth = 21;
  const fields = [
    ["Order", payment.orderNumber],
    ["Order date", payment.orderDate?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? ""],
    ["Issued", issuedFormat.format(new Date())],
    ["Customer", payment.customerName?.trim() || "Walk-in customer"],
    ["Vehicle", [vehicleType, payment.vehicleNumber?.trim()].filter(Boolean).join(" / ")],
    ["Payment", method],
  ].filter(([, value]) => value);
  const items = [
    ...payment.packages.map(item => ({ name: item.packageName, price: item.packagePrice })),
    ...payment.services.map(item => ({ name: item.serviceName, price: item.servicePrice })),
  ];
  const totals = [
    ["Subtotal", `LKR ${money.format(payment.subTotalAmount)}`],
    ...(payment.discount > 0 ? [["Discount", `- LKR ${money.format(payment.discount)}`]] : []),
    ["Total paid", `LKR ${money.format(payment.discountedTotalAmount)}`],
  ];

  const measure = new jsPDF({ unit: "mm" });
  measure.setFont("helvetica", "normal").setFontSize(9);
  const fieldLines = fields.map(([label, value]) => ({
    label,
    lines: measure.splitTextToSize(value, contentWidth - fieldLabelWidth) as string[],
  }));
  const amountHeading = "Amount (LKR)";
  const pricedItems = items.map(({ name, price }) => ({
    name,
    amount: Number.isFinite(price) ? money.format(price) : "-",
  }));
  const amountWidths = pricedItems.map(({ amount }) => measure.getTextWidth(amount));
  measure.setFont("helvetica", "bold");
  const amountWidth = Math.max(measure.getTextWidth(amountHeading), ...amountWidths);
  measure.setFont("helvetica", "normal");
  const itemLines = pricedItems.map(({ name, amount }) => ({
    lines: measure.splitTextToSize(name, contentWidth - amountWidth - 3) as string[],
    amount,
  }));
  const contentLines = [...fieldLines.map(field => field.lines), ...itemLines.map(item => item.lines)]
    .reduce((sum, lines) => sum + lines.length, 0);
  const separatorAdvance = 4.5;
  const firstSeparatorY = 17;
  const sectionGap = 1;
  const bottomMargin = 3;
  const lastBaseline = firstSeparatorY + 3 * separatorAdvance + 2 * sectionGap
    + (contentLines + totals.length) * lineHeight;
  const height = Math.ceil(lastBaseline + bottomMargin);
  const doc = new jsPDF({
    unit: "mm",
    format: [width, height],
    orientation: height < width ? "landscape" : "portrait",
  });

  function font(size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
  }

  doc.setProperties({ title: "KVK Arena Car Wash Payment Receipt" });
  font(12, true);
  doc.text("KVK ARENA CAR WASH", width / 2, 8, { align: "center" });
  font(9, true);
  doc.text("PAYMENT RECEIPT - PAID", width / 2, 13, { align: "center" });

  let y = firstSeparatorY;
  function separator() {
    doc.setLineWidth(0.2).line(margin, y, right, y);
    y += separatorAdvance;
  }

  separator();
  for (const { label, lines } of fieldLines) {
    font(9, true);
    doc.text(label, margin, y);
    font(9);
    lines.forEach((line, index) => doc.text(line, margin + fieldLabelWidth, y + index * lineHeight));
    y += lines.length * lineHeight;
  }

  y += sectionGap;
  separator();
  font(9, true);
  doc.text("Package / Service", margin, y);
  doc.text(amountHeading, right, y, { align: "right" });
  y += lineHeight;
  font(9);
  for (const { lines, amount } of itemLines) {
    doc.text(amount, right, y, { align: "right" });
    for (const line of lines) {
      doc.text(line, margin, y);
      y += lineHeight;
    }
  }

  y += sectionGap;
  separator();
  totals.forEach(([label, value], index) => {
    const isTotal = index === totals.length - 1;
    font(isTotal ? 11 : 9, isTotal);
    doc.text(label, margin, y);
    doc.text(value, right, y, { align: "right" });
    y += lineHeight;
  });

  return { doc, filename: `carwash-receipt-${payment.orderNumber}.pdf` };
}
