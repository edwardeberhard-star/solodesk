import sgMail from "@sendgrid/mail";

export function initSendgrid() {
  const key = process.env.SENDGRID_API_KEY;
  if (!key) throw new Error("Missing SENDGRID_API_KEY");
  sgMail.setApiKey(key);
}

export async function sendInvoiceEmail({ to, from, subject, text, pdfBuffer, filename }) {
  const msg = {
    to,
    from,
    subject,
    text,
    attachments: [
      {
        content: pdfBuffer.toString("base64"),
        filename: filename || "invoice.pdf",
        type: "application/pdf",
        disposition: "attachment"
      }
    ]
  };
  await sgMail.send(msg);
}
