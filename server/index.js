import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { z } from "zod";
import { getSupabaseAdmin } from "./supabase.js";
import { authMiddleware, ownerExists, registerOwner, loginOwner, signToken } from "./auth.js";
import { initSendgrid, sendInvoiceEmail } from "./email.js";
import { generateInvoicePdf } from "./pdf.js";
import { createCheckoutSession, getStripe } from "./stripe_pay.js";
import Stripe from "stripe";

dotenv.config();

const app = express();

// Stripe webhook needs raw body
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return res.status(400).send("Missing webhook secret");
    const stripe = getStripe();
    const sig = req.headers["stripe-signature"];
    const event = stripe.webhooks.constructEvent(req.body, sig, secret);

    const supa = getSupabaseAdmin();

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const invoiceId = session.metadata?.invoice_id;
      if (invoiceId) {
        await supa.from("invoices").update({ status: "paid" }).eq("id", invoiceId);
      }
    }
    res.json({ received: true });
  } catch (e) {
    res.status(400).send(`Webhook error: ${e.message}`);
  }
});

app.use(cors());
app.use(express.json({ limit: "10mb" }));

// ---- Public ----
app.get("/api/bootstrap", async (req, res) => {
  try {
    res.json({ ownerExists: await ownerExists() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/register", async (req, res) => {
  try {
    const schema = z.object({ email: z.string().email(), password: z.string().min(8) });
    const { email, password } = schema.parse(req.body);
    const id = await registerOwner(email, password);
    res.json({ token: signToken(id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
    const { email, password } = schema.parse(req.body);
    const owner = await loginOwner(email, password);
    if (!owner) return res.status(401).json({ error: "Invalid credentials" });
    res.json({ token: signToken(owner.id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- Protected ----
app.use("/api", authMiddleware);

// Settings
app.get("/api/settings", async (req, res) => {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.from("settings").select("*").eq("id", 1).single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.patch("/api/settings", async (req, res) => {
  const schema = z.object({
    business_name: z.string().min(1).optional(),
    phone: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    address: z.string().optional().nullable(),
    tax_rate: z.number().min(0).max(1).optional(),
    invoice_prefix: z.string().min(1).optional()
  });
  try {
    const patch = schema.parse(req.body);
    const supa = getSupabaseAdmin();
    const { error } = await supa.from("settings").update(patch).eq("id", 1);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Customers
app.get("/api/customers", async (req, res) => {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.from("customers").select("*").order("updated_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post("/api/customers", async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1),
      phone: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      address: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      zip: z.string().optional().nullable(),
      tags: z.string().optional().nullable(),
      notes: z.string().optional().nullable()
    });
    const body = schema.parse(req.body);
    const supa = getSupabaseAdmin();
    const { data, error } = await supa.from("customers").insert(body).select("id").single();
    if (error) return res.status(500).json({ error: error.message });
    res.json({ id: data.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Jobs
app.get("/api/jobs", async (req, res) => {
  const from = (req.query.from || "").toString();
  const to = (req.query.to || "").toString();
  const supa = getSupabaseAdmin();

  let q = supa
    .from("jobs")
    .select("*, customers(name,address,city,state,zip,email,phone)")
    .order("scheduled_date", { ascending: true })
    .order("window_start", { ascending: true });

  if (from) q = q.gte("scheduled_date", from);
  if (to) q = q.lte("scheduled_date", to);

  const { data, error } = await q;
  if (error) return res.status(500).json({ error: error.message });

  const mapped = data.map(j => ({
    ...j,
    customer_name: j.customers?.name,
    customer_address: [j.customers?.address, j.customers?.city, j.customers?.state, j.customers?.zip].filter(Boolean).join(", "),
    customer_email: j.customers?.email
  }));
  res.json(mapped);
});

app.post("/api/jobs", async (req, res) => {
  try {
    const schema = z.object({
      customer_id: z.string().uuid(),
      scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      window_start: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      window_end: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      status: z.enum(["scheduled","in_progress","completed","cancelled"]).optional(),
      treatment_notes: z.string().optional().nullable(),
      materials_json: z.any().optional().nullable(),
      checklist_json: z.any().optional().nullable()
    });
    const body = schema.parse(req.body);
    const supa = getSupabaseAdmin();
    const { data, error } = await supa.from("jobs").insert(body).select("id").single();
    if (error) return res.status(500).json({ error: error.message });
    res.json({ id: data.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.patch("/api/jobs/:id", async (req, res) => {
  try {
    const schema = z.object({
      scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      window_start: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      window_end: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      status: z.enum(["scheduled","in_progress","completed","cancelled"]).optional(),
      treatment_notes: z.string().optional().nullable(),
      materials_json: z.any().optional().nullable(),
      checklist_json: z.any().optional().nullable()
    });
    const patch = schema.parse(req.body);
    const id = req.params.id;
    const supa = getSupabaseAdmin();
    const { error } = await supa.from("jobs").update(patch).eq("id", id);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Photos: create signed upload URL, then confirm
app.post("/api/photos/upload-url", async (req, res) => {
  try {
    const schema = z.object({
      job_id: z.string().uuid(),
      filename: z.string().min(1),
      content_type: z.string().min(1)
    });
    const { job_id, filename } = schema.parse(req.body);

    const supa = getSupabaseAdmin();
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `jobs/${job_id}/${Date.now()}_${safeName}`;

    // signed upload url (valid 10 minutes)
    const { data, error } = await supa.storage.from("job-photos").createSignedUploadUrl(path);
    if (error) return res.status(500).json({ error: error.message });

    res.json({ path, uploadUrl: data.signedUrl, token: data.token });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/photos/commit", async (req, res) => {
  try {
    const schema = z.object({
      job_id: z.string().uuid(),
      path: z.string().min(1),
      caption: z.string().optional().nullable()
    });
    const body = schema.parse(req.body);
    const supa = getSupabaseAdmin();

    const { data, error } = await supa.from("photos").insert({
      job_id: body.job_id,
      storage_path: body.path,
      caption: body.caption || null
    }).select("id").single();
    if (error) return res.status(500).json({ error: error.message });

    res.json({ id: data.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/jobs/:id/photos", async (req, res) => {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.from("photos").select("*").eq("job_id", req.params.id).order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });

  // Return signed view URLs (valid 1 hour)
  const out = [];
  for (const p of data) {
    const { data: signed, error: e2 } = await supa.storage.from("job-photos").createSignedUrl(p.storage_path, 3600);
    out.push({ ...p, url: e2 ? null : signed.signedUrl });
  }
  res.json(out);
});

// Invoices
app.post("/api/invoices/from-job", async (req, res) => {
  try {
    const schema = z.object({
      job_id: z.string().uuid(),
      items: z.array(z.object({
        description: z.string().min(1),
        qty: z.number().positive(),
        unit_price_cents: z.number().int().nonnegative()
      })).min(1)
    });
    const { job_id, items } = schema.parse(req.body);

    const supa = getSupabaseAdmin();
    const { data: job, error: jobErr } = await supa.from("jobs").select("*").eq("id", job_id).single();
    if (jobErr) return res.status(404).json({ error: "Job not found" });

    const { data: settings, error: setErr } = await supa.from("settings").select("*").eq("id", 1).single();
    if (setErr) return res.status(500).json({ error: setErr.message });

    const invoiceNumber = `${settings.invoice_prefix}${settings.invoice_next}`;
    const subtotal = items.reduce((sum, it) => sum + Math.round(it.qty * it.unit_price_cents), 0);
    const tax = Math.round(subtotal * Number(settings.tax_rate || 0));
    const total = subtotal + tax;

    // increment invoice number
    await supa.from("settings").update({ invoice_next: settings.invoice_next + 1 }).eq("id", 1);

    const { data: invoice, error: invErr } = await supa.from("invoices").insert({
      customer_id: job.customer_id,
      job_id: job.id,
      invoice_number: invoiceNumber,
      status: "unpaid",
      subtotal_cents: subtotal,
      tax_cents: tax,
      total_cents: total
    }).select("*").single();
    if (invErr) return res.status(500).json({ error: invErr.message });

    const itemsRows = items.map(it => ({
      invoice_id: invoice.id,
      description: it.description,
      qty: it.qty,
      unit_price_cents: it.unit_price_cents,
      line_total_cents: Math.round(it.qty * it.unit_price_cents)
    }));
    const { error: itemErr } = await supa.from("invoice_items").insert(itemsRows);
    if (itemErr) return res.status(500).json({ error: itemErr.message });

    res.json({ invoice_id: invoice.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/invoices", async (req, res) => {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa
    .from("invoices")
    .select("*, customers(name,email)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map(i => ({ ...i, customer_name: i.customers?.name, customer_email: i.customers?.email })));
});

app.get("/api/invoices/:id", async (req, res) => {
  const supa = getSupabaseAdmin();
  const { data: inv, error } = await supa.from("invoices").select("*").eq("id", req.params.id).single();
  if (error) return res.status(404).json({ error: "Not found" });
  const { data: items } = await supa.from("invoice_items").select("*").eq("invoice_id", inv.id);
  res.json({ invoice: inv, items });
});

app.patch("/api/invoices/:id", async (req, res) => {
  try {
    const schema = z.object({ status: z.enum(["unpaid","partial","paid","void","sent"]).optional() });
    const patch = schema.parse(req.body);
    const supa = getSupabaseAdmin();
    const { error } = await supa.from("invoices").update(patch).eq("id", req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Create Stripe pay link for invoice
app.post("/api/invoices/:id/create-pay-link", async (req, res) => {
  try {
    const supa = getSupabaseAdmin();
    const { data: inv, error } = await supa.from("invoices").select("*").eq("id", req.params.id).single();
    if (error) return res.status(404).json({ error: "Invoice not found" });

    const { data: cust, error: cErr } = await supa.from("customers").select("*").eq("id", inv.customer_id).single();
    if (cErr) return res.status(404).json({ error: "Customer not found" });

    const appUrl = process.env.APP_PUBLIC_URL || "http://localhost:8787";
    const session = await createCheckoutSession({
      invoice: inv,
      customer: cust,
      successUrl: `${appUrl}/pay/success`,
      cancelUrl: `${appUrl}/pay/cancel`
    });

    const { error: upErr } = await supa.from("invoices").update({
      stripe_checkout_url: session.url,
      stripe_session_id: session.id
    }).eq("id", inv.id);
    if (upErr) return res.status(500).json({ error: upErr.message });

    res.json({ url: session.url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Email invoice PDF
app.post("/api/invoices/:id/send", async (req, res) => {
  try {
    initSendgrid();
    const schema = z.object({ to: z.string().email().optional() });
    const { to } = schema.parse(req.body || {});
    const supa = getSupabaseAdmin();

    const { data: inv, error: invErr } = await supa.from("invoices").select("*").eq("id", req.params.id).single();
    if (invErr) return res.status(404).json({ error: "Invoice not found" });

    const { data: cust, error: cErr } = await supa.from("customers").select("*").eq("id", inv.customer_id).single();
    if (cErr) return res.status(404).json({ error: "Customer not found" });

    const { data: settings, error: sErr } = await supa.from("settings").select("*").eq("id", 1).single();
    if (sErr) return res.status(500).json({ error: sErr.message });

    const { data: items, error: iErr } = await supa.from("invoice_items").select("*").eq("invoice_id", inv.id);
    if (iErr) return res.status(500).json({ error: iErr.message });

    // Ensure pay link exists
    let payUrl = inv.stripe_checkout_url;
    if (!payUrl) {
      const appUrl = process.env.APP_PUBLIC_URL || "http://localhost:8787";
      const session = await createCheckoutSession({
        invoice: inv,
        customer: cust,
        successUrl: `${appUrl}/pay/success`,
        cancelUrl: `${appUrl}/pay/cancel`
      });
      payUrl = session.url;
      await supa.from("invoices").update({ stripe_checkout_url: payUrl, stripe_session_id: session.id }).eq("id", inv.id);
    }

    const pdf = await generateInvoicePdf({ settings, customer: cust, invoice: inv, items, payUrl });

    const sendTo = to || cust.email;
    if (!sendTo) return res.status(400).json({ error: "Customer has no email; pass {to} to send." });

    const fromEmail = process.env.SENDGRID_FROM_EMAIL;
    if (!fromEmail) return res.status(500).json({ error: "Missing SENDGRID_FROM_EMAIL" });

    await sendInvoiceEmail({
      to: sendTo,
      from: fromEmail,
      subject: `Invoice ${inv.invoice_number} - ${settings.business_name}`,
      text: `Hi ${cust.name},\n\nAttached is your invoice ${inv.invoice_number}.\nPay online here: ${payUrl}\n\nThanks,\n${settings.business_name}`,
      pdfBuffer: pdf,
      filename: `${inv.invoice_number}.pdf`
    });

    await supa.from("invoices").update({ status: "sent" }).eq("id", inv.id);

    res.json({ ok: true, payUrl });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Dashboard (simple)
app.get("/api/dashboard", async (req, res) => {
  const supa = getSupabaseAdmin();
  const today = new Date().toISOString().slice(0,10);

  const { data: jobs } = await supa
    .from("jobs")
    .select("*, customers(name,address,city,state,zip)")
    .eq("scheduled_date", today)
    .order("window_start", { ascending: true });

  const { data: openInvoices } = await supa
    .from("invoices")
    .select("*, customers(name)")
    .not("status", "in", "(paid,void)")
    .order("created_at", { ascending: false })
    .limit(10);

  const { count: customerCount } = await supa.from("customers").select("*", { count: "exact", head: true });
  const { count: upcomingCount } = await supa.from("jobs").select("*", { count: "exact", head: true }).gte("scheduled_date", today);

  res.json({
    todaysJobs: (jobs || []).map(j => ({
      ...j,
      customer_name: j.customers?.name,
      address: [j.customers?.address, j.customers?.city, j.customers?.state, j.customers?.zip].filter(Boolean).join(", ")
    })),
    openInvoices: (openInvoices || []).map(i => ({ ...i, customer_name: i.customers?.name })),
    stats: { customers: customerCount || 0, upcoming_jobs: upcomingCount || 0 }
  });
});

// ---- Offline Sync ----
// Client sends: { lastSync: ISO string or null, mutations: [{id,type,payload,createdAt}] }
// Server applies mutations, then returns all changed rows since lastSync.
app.post("/api/sync", async (req, res) => {
  try {
    const schema = z.object({
      lastSync: z.string().datetime().optional().nullable(),
      mutations: z.array(z.object({
        id: z.string(),
        type: z.string(),
        payload: z.any(),
        createdAt: z.string()
      })).default([])
    });
    const body = schema.parse(req.body);
    const supa = getSupabaseAdmin();

    // Apply mutations in order
    for (const m of body.mutations) {
      const t = m.type;
      const p = m.payload;

      if (t === "customer.create") {
        await supa.from("customers").insert(p);
      } else if (t === "customer.update") {
        await supa.from("customers").update(p.patch).eq("id", p.id);
      } else if (t === "job.create") {
        await supa.from("jobs").insert(p);
      } else if (t === "job.update") {
        await supa.from("jobs").update(p.patch).eq("id", p.id);
      } else if (t === "invoice.create_from_job") {
        // payload: { job_id, items }
        // create invoice server-side (call internal logic by hitting our own route style)
        // We'll re-run logic inline:
        const jobId = p.job_id;
        const items = p.items;
        const { data: job, error: jobErr } = await supa.from("jobs").select("*").eq("id", jobId).single();
        if (jobErr) continue;

        const { data: settings } = await supa.from("settings").select("*").eq("id", 1).single();
        const invoiceNumber = `${settings.invoice_prefix}${settings.invoice_next}`;
        const subtotal = items.reduce((sum, it) => sum + Math.round(it.qty * it.unit_price_cents), 0);
        const tax = Math.round(subtotal * Number(settings.tax_rate || 0));
        const total = subtotal + tax;

        await supa.from("settings").update({ invoice_next: settings.invoice_next + 1 }).eq("id", 1);

        const { data: invoice } = await supa.from("invoices").insert({
          customer_id: job.customer_id,
          job_id: job.id,
          invoice_number: invoiceNumber,
          status: "unpaid",
          subtotal_cents: subtotal,
          tax_cents: tax,
          total_cents: total
        }).select("*").single();

        const itemsRows = items.map(it => ({
          invoice_id: invoice.id,
          description: it.description,
          qty: it.qty,
          unit_price_cents: it.unit_price_cents,
          line_total_cents: Math.round(it.qty * it.unit_price_cents)
        }));
        await supa.from("invoice_items").insert(itemsRows);
      } else if (t === "invoice.mark_status") {
        await supa.from("invoices").update({ status: p.status }).eq("id", p.id);
      }
      // Photos are handled client-side by upload-url + commit when online.
    }

    const since = body.lastSync || "1970-01-01T00:00:00.000Z";
    const now = new Date().toISOString();

    const [customers, jobs, photos, invoices, invoiceItems] = await Promise.all([
      supa.from("customers").select("*").gte("updated_at", since),
      supa.from("jobs").select("*").gte("updated_at", since),
      supa.from("photos").select("*").gte("updated_at", since),
      supa.from("invoices").select("*").gte("updated_at", since),
      supa.from("invoice_items").select("*").gte("updated_at", since)
    ]);

    res.json({
      serverTime: now,
      changes: {
        customers: customers.data || [],
        jobs: jobs.data || [],
        photos: photos.data || [],
        invoices: invoices.data || [],
        invoice_items: invoiceItems.data || []
      }
    });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Basic success/cancel pages for Stripe redirects
app.get("/pay/success", (req, res) => {
  res.send("<h2>Payment successful. You can close this tab.</h2>");
});
app.get("/pay/cancel", (req, res) => {
  res.send("<h2>Payment canceled. You can close this tab.</h2>");
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => console.log(`SoloDesk API running on :${PORT}`));
