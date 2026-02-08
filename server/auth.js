import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getSupabaseAdmin } from "./supabase.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev_change_me";

export function signToken(ownerId) {
  return jwt.sign({ ownerId }, JWT_SECRET, { expiresIn: "30d" });
}

export function authMiddleware(req, res, next) {
  const hdr = req.headers.authorization || "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

export async function ownerExists() {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.from("owner").select("id").limit(1);
  if (error) throw error;
  return (data?.length || 0) > 0;
}

export async function registerOwner(email, password) {
  const supa = getSupabaseAdmin();
  const schema = z.object({ email: z.string().email(), password: z.string().min(8) });
  const parsed = schema.parse({ email, password });

  const exists = await ownerExists();
  if (exists) throw new Error("Owner already exists");

  const hash = bcrypt.hashSync(parsed.password, 10);
  const { data, error } = await supa.from("owner").insert({ email: parsed.email, password_hash: hash }).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function loginOwner(email, password) {
  const supa = getSupabaseAdmin();
  const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
  const parsed = schema.parse({ email, password });

  const { data, error } = await supa.from("owner").select("*").eq("email", parsed.email).single();
  if (error) return null;

  const ok = bcrypt.compareSync(parsed.password, data.password_hash);
  return ok ? data : null;
}
