// Supabase Edge Function: emails the day's canteen feedback summary for one session.
// Called by pg_cron (see supabase/schedule_daily_feedback_email.sql):
//   16:00 IST -> { "meal": "lunch" }    23:00 IST -> { "meal": "dinner" }
// Optional body field "date": "YYYY-MM-DD" (defaults to today in IST) to resend a past day.
//
// Configuration = Supabase secrets (Project > Edge Functions > Secrets, or `supabase secrets set`):
//   SMTP_HOST       e.g. smtp.yourcompany.com
//   SMTP_PORT       465 (implicit TLS). Supabase blocks outbound 25 and 587.
//   SMTP_USERNAME   mailbox / relay user
//   SMTP_PASSWORD   its password or app password
//   SMTP_FROM       e.g. "Canteen Feedback <canteen@yourcompany.com>"
//   REPORT_TO       comma-separated recipients (defaults to the address below)
//   CRON_SECRET     any long random string; pg_cron sends it so only the schedule can trigger mail
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to every Edge Function automatically.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const DEFAULT_REPORT_TO = "arulfrances.s@hirotecindia.com";
const DINNER_START_MINUTES = 18 * 60; // same cutoff as the kiosk
const SESSION_LABEL: Record<string, string> = { lunch: "Lunch", dinner: "Dinner" };
const LEVELS = [
  { key: "good", label: "Good", color: "#257de0" },
  { key: "average", label: "Average", color: "#8a8a8a" },
  { key: "poor", label: "Poor", color: "#ec4647" },
] as const;
type Level = typeof LEVELS[number]["key"];

type Row = {
  id: string; feedback_date: string; rating: number; feedback_type: string;
  food_item: string | null; reason: string | null; created_at: string | null;
  submission_id?: string | null; meal_type?: string | null; submitted_at?: string | null;
  employee_id?: string | null; employee_name?: string | null; employee_department?: string | null;
};

const overallLevel = (r: number): Level => (r >= 4 ? "good" : r >= 2 ? "average" : "poor");
const itemKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const titleCase = (s: string) => String(s || "").toLowerCase().split(/[\s_-]+/).filter(Boolean)
  .map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function istParts(value: string | Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return {
    date: `${p.year}-${p.month}-${p.day}`, hour, minute: Number(p.minute),
    time: `${String(hour % 12 || 12).padStart(2, "0")}:${p.minute} ${hour < 12 ? "AM" : "PM"}`,
  };
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return new Response("Forbidden", { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const meal = body.meal === "dinner" ? "dinner" : body.meal === "lunch" ? "lunch" : null;
  if (!meal) return new Response('Body must include "meal": "lunch" or "dinner"', { status: 400 });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date ?? "") ? body.date : istParts(new Date()).date;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const [{ data: rows, error: fbErr }, { data: menuRow, error: menuErr }] = await Promise.all([
    db.from("feedback").select("*").eq("feedback_date", date).limit(10000),
    db.from("daily_menu").select("items").eq("menu_date", date).eq("meal_type", meal).maybeSingle(),
  ]);
  if (fbErr || menuErr) return new Response(`Database error: ${(fbErr || menuErr)!.message}`, { status: 500 });

  // ---- rows -> one submission per person (same rules as the admin Reports tab) ----
  type Sub = { rating: number; time: string; when: string; empId: string; name: string; dept: string;
    liked: Map<string, string>; problems: Map<string, { name: string; reasons: string[] }> };
  const subs = new Map<string, Sub>();
  for (const r of (rows ?? []) as Row[]) {
    const when = r.submitted_at || r.created_at || "";
    const ist = when ? istParts(when) : null;
    const rowMeal = r.meal_type ||
      (ist && ist.hour * 60 + ist.minute >= DINNER_START_MINUTES ? "dinner" : "lunch");
    if (rowMeal !== meal) continue;
    const key = r.submission_id || `legacy:${r.created_at || r.id}|${r.rating}`;
    if (!subs.has(key)) {
      subs.set(key, { rating: r.rating, time: ist?.time ?? "", when, empId: r.employee_id || "",
        name: r.employee_name || "", dept: r.employee_department || "", liked: new Map(), problems: new Map() });
    }
    const s = subs.get(key)!;
    const name = titleCase(r.food_item || "");
    if (r.feedback_type === "good_food" && r.food_item) s.liked.set(itemKey(name), name);
    if (r.feedback_type === "reason" && r.food_item) {
      const k = itemKey(name);
      if (!s.problems.has(k)) s.problems.set(k, { name, reasons: [] });
      if (r.reason) s.problems.get(k)!.reasons.push(r.reason);
    }
  }
  const people = [...subs.values()].sort((a, b) => a.when.localeCompare(b.when));

  // ---- menu-wise Good / Average / Poor ----
  const items = new Map<string, { name: string; good: number; average: number; poor: number; remarks: Map<string, number> }>();
  const addItem = (name: string) => { const k = itemKey(name); if (!items.has(k)) items.set(k, { name, good: 0, average: 0, poor: 0, remarks: new Map() }); };
  ((menuRow?.items ?? []) as string[]).forEach((i) => addItem(titleCase(i)));
  people.forEach((p) => { p.liked.forEach((n) => addItem(n)); p.problems.forEach((v) => addItem(v.name)); });
  for (const p of people) {
    for (const [k, it] of items) {
      if (p.problems.has(k)) {
        it.poor++;
        p.problems.get(k)!.reasons.forEach((r) => it.remarks.set(r, (it.remarks.get(r) ?? 0) + 1));
      } else if (p.liked.has(k)) it.good++;
      // Problems picked for other items only: leave this one unrated instead of Poor
      else if (!p.problems.size) it[overallLevel(p.rating)]++;
    }
  }

  const count = (lvl: Level) => people.filter((p) => overallLevel(p.rating) === lvl).length;
  const pct = (n: number) => (people.length ? Math.round((n / people.length) * 100) : 0);
  const [y, m, d] = date.split("-");
  const dateText = `${d}/${m}/${y}`;
  const session = SESSION_LABEL[meal];
  const dot = (lvl: Level) => `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${LEVELS.find((l) => l.key === lvl)!.color};margin-right:5px"></span>`;
  const td = "padding:6px 8px;border-bottom:1px solid #e3e9ef;text-align:left;vertical-align:top";
  const th = `${td};background:#eef4fa;color:#12324a;font-size:12px`;

  const itemRows = [...items.values()].map((it, i) => {
    const total = it.good + it.average + it.poor;
    const cell = (n: number, lvl: Level) => `<td style="${td};white-space:nowrap">${n ? `${dot(lvl)}${n} <span style="color:#667">(${Math.round((n / total) * 100)}%)</span>` : '<span style="color:#999">0</span>'}</td>`;
    const remarks = [...it.remarks.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => (n > 1 ? `${r} ×${n}` : r)).join(", ");
    return `<tr><td style="${td}">${i + 1}</td><td style="${td}">${esc(it.name)}</td>${cell(it.good, "good")}${cell(it.average, "average")}${cell(it.poor, "poor")}<td style="${td}">${esc(remarks) || "—"}</td></tr>`;
  }).join("");

  const peopleRows = people.map((p) => {
    const lvl = LEVELS.find((l) => l.key === overallLevel(p.rating))!;
    const problems = [...p.problems.values()].map((v) => `${v.name}: ${v.reasons.join(", ")}`).join("; ");
    return `<tr><td style="${td}">${esc(p.time)}</td><td style="${td}">${esc(p.empId) || "—"}</td><td style="${td}">${esc(p.name) || "—"}</td><td style="${td}">${esc(p.dept) || "—"}</td><td style="${td};white-space:nowrap">${dot(lvl.key)}${lvl.label}</td><td style="${td}">${esc([...p.liked.values()].join(", ")) || "—"}</td><td style="${td}">${esc(problems) || "—"}</td></tr>`;
  }).join("");

  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#191919;max-width:860px">
    <h2 style="color:#12324a;margin:0 0 4px">${session} feedback summary: ${dateText}</h2>
    <p style="color:#536575;margin:0 0 16px">${people.length} ${people.length === 1 ? "person" : "people"} gave feedback.</p>
    <table style="border-collapse:collapse;margin-bottom:18px"><tr>
      ${LEVELS.map((l) => `<td style="padding:10px 16px;background:#f4f7f9;border:4px solid #fff"><div style="font-size:22px;font-weight:bold">${count(l.key)} <span style="font-size:13px;color:#667">(${pct(count(l.key))}%)</span></div><div style="font-size:12px;color:#555">${dot(l.key)}${l.key === "good" ? "Positive (Good)" : l.key === "poor" ? "Negative (Poor)" : "Average"}</div></td>`).join("")}
    </tr></table>
    <h3 style="color:#176b9a;margin:0 0 8px">Menu-wise feedback</h3>
    ${itemRows ? `<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="${th}">S.No</th><th style="${th}">Menu item</th><th style="${th}">Good</th><th style="${th}">Average</th><th style="${th}">Poor</th><th style="${th}">Remarks</th></tr>${itemRows}</table>`
      : `<p style="color:#667">No ${session.toLowerCase()} menu was saved for this day.</p>`}
    <h3 style="color:#176b9a;margin:20px 0 8px">Every feedback</h3>
    ${peopleRows ? `<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="${th}">Time</th><th style="${th}">E.No</th><th style="${th}">Name</th><th style="${th}">Department</th><th style="${th}">Overall</th><th style="${th}">Loved</th><th style="${th}">Problems</th></tr>${peopleRows}</table>`
      : `<p style="color:#667">No feedback was given for ${session.toLowerCase()} today.</p>`}
    <p style="color:#8a99ab;font-size:11px;margin-top:20px">Items a person did not pick take their overall rating, unless they picked problems for other items (then those are left unrated). Full forms and Excel are on the admin Reports page.</p>
  </div>`;

  const smtp = new SMTPClient({
    connection: {
      hostname: Deno.env.get("SMTP_HOST")!,
      port: Number(Deno.env.get("SMTP_PORT") ?? 465),
      tls: true,
      auth: { username: Deno.env.get("SMTP_USERNAME")!, password: Deno.env.get("SMTP_PASSWORD")! },
    },
  });
  try {
    await smtp.send({
      from: Deno.env.get("SMTP_FROM")!,
      to: (Deno.env.get("REPORT_TO") || DEFAULT_REPORT_TO).split(",").map((s) => s.trim()).filter(Boolean),
      subject: `Canteen ${session} feedback – ${dateText} (${people.length} ${people.length === 1 ? "person" : "people"}, ${count("poor")} poor)`,
      html,
      content: "auto",
    });
  } catch (err) {
    return new Response(`SMTP send failed: ${(err as Error).message}`, { status: 502 });
  } finally {
    await smtp.close().catch(() => {});
  }
  return new Response(JSON.stringify({ sent: true, date, meal, people: people.length }), {
    headers: { "Content-Type": "application/json" },
  });
});
