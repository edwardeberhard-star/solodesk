import PDFDocument from "pdfkit";

export function generateInvoicePdf({ settings, customer, invoice, items, payUrl }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "LETTER", margin: 48 });
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      // Header
      doc.fontSize(20).text(settings.business_name || "SoloDesk", { align: "left" });
      doc.moveDown(0.2);
      doc.fontSize(10).fillColor("#444");
      const headerLines = [
        settings.address,
        settings.phone,
        settings.email
      ].filter(Boolean);
      headerLines.forEach(l => doc.text(l));
      doc.fillColor("#000");
      doc.moveDown(1);

      doc.fontSize(16).text("Invoice", { align: "left" });
      doc.moveDown(0.5);

      doc.fontSize(10).text(`Invoice #: ${invoice.invoice_number}`);
      doc.text(`Date: ${new Date(invoice.created_at).toLocaleDateString()}`);
      doc.text(`Status: ${invoice.status}`);
      doc.moveDown(0.8);

      // Bill to
      doc.fontSize(12).text("Bill To", { underline: true });
      doc.moveDown(0.2);
      doc.fontSize(10).text(customer.name);
      const addr = [customer.address, customer.city, customer.state, customer.zip].filter(Boolean).join(", ");
      if (addr) doc.text(addr);
      if (customer.email) doc.text(customer.email);
      if (customer.phone) doc.text(customer.phone);
      doc.moveDown(0.8);

      // Items table
      doc.fontSize(12).text("Items", { underline: true });
      doc.moveDown(0.3);

      const startX = doc.x;
      const colDesc = startX;
      const colQty = startX + 300;
      const colUnit = startX + 360;
      const colTotal = startX + 460;

      doc.fontSize(10).text("Description", colDesc, doc.y);
      doc.text("Qty", colQty, doc.y);
      doc.text("Unit", colUnit, doc.y);
      doc.text("Total", colTotal, doc.y);
      doc.moveDown(0.3);
      doc.moveTo(startX, doc.y).lineTo(startX + 520, doc.y).stroke();
      doc.moveDown(0.3);

      const money = (cents) => `$${(cents / 100).toFixed(2)}`;

      items.forEach(it => {
        doc.text(it.description, colDesc, doc.y, { width: 280 });
        doc.text(String(it.qty), colQty, doc.y);
        doc.text(money(it.unit_price_cents), colUnit, doc.y);
        doc.text(money(it.line_total_cents), colTotal, doc.y);
        doc.moveDown(0.6);
      });

      doc.moveDown(0.5);
      doc.moveTo(startX, doc.y).lineTo(startX + 520, doc.y).stroke();
      doc.moveDown(0.5);

      // Totals
      doc.fontSize(10).text(`Subtotal: ${money(invoice.subtotal_cents)}`, { align: "right" });
      doc.text(`Tax: ${money(invoice.tax_cents)}`, { align: "right" });
      doc.fontSize(12).text(`Total: ${money(invoice.total_cents)}`, { align: "right" });

      if (payUrl) {
        doc.moveDown(1);
        doc.fontSize(10).fillColor("#0b57d0").text(`Pay Online: ${payUrl}`, { link: payUrl, underline: true });
        doc.fillColor("#000");
      }

      doc.moveDown(1.5);
      doc.fontSize(9).fillColor("#666").text("Thank you for your business.", { align: "left" });

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}
