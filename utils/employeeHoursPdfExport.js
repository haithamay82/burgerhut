import html2canvas from "html2canvas";
import { formatHoursMinutes } from "@/utils/employeeHours";

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatMoney(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "₪0.00";
  return `₪${v.toFixed(2)}`;
}

function formatDuration(minutes, durationTpl) {
  const { hours, minutes: rem } = formatHoursMinutes(minutes);
  return String(durationTpl || "{h}:{m}")
    .replace("{h}", String(hours))
    .replace("{m}", String(rem));
}

function formatDayLabel(dayKey, locale) {
  const [y, m, d] = String(dayKey)
    .split("-")
    .map((x) => Number(x));
  if (!y || !m || !d) return dayKey;
  const loc = locale === "ar" ? "ar" : "he-IL";
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString(loc, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function filterMonthEntries(entries, monthKey) {
  const prefix = String(monthKey || "").slice(0, 7);
  const list = Array.isArray(entries) ? entries : [];
  if (!/^\d{4}-\d{2}$/.test(prefix)) return list.slice();
  return list.filter((e) => String(e.dayKey || "").startsWith(prefix));
}

function formatMonthLabel(monthKey, locale) {
  const [y, m] = String(monthKey)
    .split("-")
    .map((x) => Number(x));
  if (!y || !m) return String(monthKey || "");
  const loc = locale === "ar" ? "ar" : "he-IL";
  return new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)).toLocaleDateString(loc, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function sumRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return {
    minutes: list.reduce((s, r) => s + (Number(r.minutes) || 0), 0),
    cost:
      Math.round(
        list.reduce((s, r) => s + (Number(r.costIls) || 0), 0) * 100
      ) / 100,
  };
}

function groupRowsByMonth(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = String(row.dayKey || "").slice(0, 7);
    const mk = /^\d{4}-\d{2}$/.test(key) ? key : "—";
    if (!groups.has(mk)) groups.set(mk, []);
    groups.get(mk).push(row);
  }
  return [...groups.entries()].sort((a, b) =>
    String(b[0]).localeCompare(String(a[0]))
  );
}

/** @param {Array<{ dayKey?: string }>} entries */
export function employeeHoursPdfMonthKeys(entries) {
  const keys = new Set();
  for (const row of Array.isArray(entries) ? entries : []) {
    const key = String(row?.dayKey || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key)) keys.add(key);
  }
  return [...keys].sort((a, b) => b.localeCompare(a));
}

/**
 * @param {{
 *   title: string,
 *   brand?: string,
 *   monthKey?: string,
 *   scope?: "month" | "all",
 *   locale?: string,
 *   labels: Record<string, string>,
 *   sections: Array<{
 *     employee: {
 *       name: string,
 *       currentRateIls?: number,
 *       monthMinutes?: number,
 *       monthCostIls?: number,
 *       totalEarnedIls?: number,
 *       paidTotalIls?: number,
 *       balanceIls?: number,
 *     },
 *     entries: Array<{
 *       dayKey: string,
 *       start?: string,
 *       end?: string,
 *       minutes?: number,
 *       rateIls?: number,
 *       costIls?: number,
 *     }>,
 *   }>,
 *   fileName?: string,
 * }} opts
 */
const PAGE_WIDTH = 794;
const ROWS_PER_PAGE = 16;

function chunkRows(rows, size) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return [[]];
  const pages = [];
  for (let i = 0; i < list.length; i += size) pages.push(list.slice(i, i + size));
  return pages;
}

function tableHtml(rows, locale, L) {
  const bodyRows =
    rows.length === 0
      ? `<tr><td colspan="6" style="padding:8px;color:#666;">${escapeHtml(
          L.empty || ""
        )}</td></tr>`
      : rows
          .map(
            (r) => `<tr>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(
              formatDayLabel(r.dayKey, locale)
            )}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;font-variant-numeric:tabular-nums;">${escapeHtml(
              r.start || ""
            )}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;font-variant-numeric:tabular-nums;">${escapeHtml(
              r.end || ""
            )}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(
              formatDuration(r.minutes, L.duration)
            )}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(
              formatMoney(r.rateIls)
            )}</td>
            <td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;font-weight:600;">${escapeHtml(
              formatMoney(r.costIls)
            )}</td>
          </tr>`
          )
          .join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:11px;text-align:right;">
          <thead>
            <tr style="background:#f3f4f6;color:#374151;">
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colDate)}</th>
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colStart)}</th>
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colEnd)}</th>
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colTotal)}</th>
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colRate)}</th>
              <th style="padding:7px 8px;font-weight:700;">${escapeHtml(L.colCost)}</th>
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>`;
}

function jerusalemMonthKey(date = new Date()) {
  return date
    .toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })
    .slice(0, 7);
}

function summaryGridHtml({
  L,
  hoursLabel,
  costLabel,
  totals,
  emp,
  allPeriod,
  showBalance,
}) {
  const balanceLine = `<div>${escapeHtml(L.balance)}: <strong>${escapeHtml(
    formatMoney(emp.balanceIls)
  )}</strong></div>`;
  const periodFinance = allPeriod
    ? `<div>${escapeHtml(L.totalEarned)}: <strong>${escapeHtml(
        formatMoney(emp.totalEarnedIls)
      )}</strong></div>
          <div>${escapeHtml(L.periodPaid || L.paid)}: <strong>${escapeHtml(
        formatMoney(
          emp.periodPaidIls != null ? emp.periodPaidIls : emp.paidTotalIls
        )
      )}</strong></div>
          ${balanceLine}`
    : showBalance
      ? balanceLine
      : "";
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;margin-bottom:12px;font-size:12px;color:#333;">
          <div>${escapeHtml(L.hourRate)}: <strong>${escapeHtml(
            formatMoney(emp.currentRateIls)
          )}</strong></div>
          <div>${escapeHtml(hoursLabel)}: <strong>${escapeHtml(
            formatDuration(totals.minutes, L.duration)
          )}</strong></div>
          <div>${escapeHtml(costLabel)}: <strong>${escapeHtml(
            formatMoney(totals.cost)
          )}</strong></div>
          ${periodFinance}
        </div>`;
}

async function captureReportPage(html) {
  const host = document.createElement("div");
  host.setAttribute("dir", "rtl");
  host.style.cssText = [
    "position:fixed",
    "left:0",
    "top:0",
    `width:${PAGE_WIDTH}px`,
    "background:#ffffff",
    "color:#111",
    "padding:28px 32px",
    "box-sizing:border-box",
    "font-family:Arial,Helvetica,sans-serif",
    "z-index:2147483646",
  ].join(";");
  host.innerHTML = html;
  document.body.appendChild(host);
  try {
    const height = Math.max(1, Math.ceil(host.scrollHeight));
    return await html2canvas(host, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: "#ffffff",
      logging: false,
      width: PAGE_WIDTH,
      height,
      windowWidth: PAGE_WIDTH,
      windowHeight: height,
      scrollX: 0,
      scrollY: 0,
      x: 0,
      y: 0,
    });
  } finally {
    host.remove();
  }
}

export async function downloadEmployeeHoursPdf(opts) {
  const {
    title,
    brand = "Burger Hut",
    monthKey,
    scope = "month",
    locale = "he",
    labels,
    sections,
    fileName,
  } = opts;
  const L = labels || {};
  const allPeriod = scope === "all";
  const safeSections = Array.isArray(sections) ? sections : [];
  const rangeLine = allPeriod
    ? L.allPeriod || ""
    : `${L.monthLabel || ""}: ${formatMonthLabel(monthKey, locale)}`;
  const hoursLabel = allPeriod ? L.periodHours || L.monthHours : L.monthHours;
  const costLabel = allPeriod ? L.periodCost || L.monthCost : L.monthCost;

  const pageHead = (employeeName) => `
    <div style="border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:14px;">
      <div style="font-size:11px;letter-spacing:0.04em;color:#666;margin-bottom:4px;">${escapeHtml(
        brand
      )}</div>
      <h1 style="margin:0;font-size:20px;color:#111;">${escapeHtml(title || "")}</h1>
      <div style="margin-top:4px;font-size:13px;color:#444;">${escapeHtml(rangeLine)}</div>
    </div>
    <h2 style="margin:0 0 8px;font-size:16px;color:#111;">${escapeHtml(
      employeeName || ""
    )}</h2>`;

  const pages = [];
  for (const sec of safeSections) {
    const emp = sec.employee || { name: "" };
    const source = allPeriod
      ? [...(sec.entries || [])]
      : filterMonthEntries(sec.entries, monthKey);
    const rows = source.sort((a, b) =>
      String(a.dayKey).localeCompare(String(b.dayKey))
    );
    const totals = sumRows(rows);
    const reportMonth = String(monthKey || "").slice(0, 7);
    const currentMonth = /^\d{4}-\d{2}$/.test(String(emp.monthKey || ""))
      ? String(emp.monthKey).slice(0, 7)
      : jerusalemMonthKey();
    const summary = summaryGridHtml({
      L,
      hoursLabel,
      costLabel,
      totals,
      emp,
      allPeriod,
      showBalance: !allPeriod && reportMonth === currentMonth,
    });

    const blocks = allPeriod
      ? groupRowsByMonth(rows).map(([mk, monthRows], index) => {
          const monthTotals = sumRows(monthRows);
          const sorted = [...monthRows].sort((a, b) =>
            String(a.dayKey).localeCompare(String(b.dayKey))
          );
          const heading = `<div style="margin-top:${index === 0 ? 0 : 8}px;">
              <h3 style="margin:0 0 4px;font-size:13px;color:#111;">${escapeHtml(
                formatMonthLabel(mk, locale)
              )}</h3>
              <p style="margin:0 0 6px;font-size:12px;color:#333;">${escapeHtml(
                L.monthCost || ""
              )}: <strong>${escapeHtml(
                formatMoney(monthTotals.cost)
              )}</strong> · ${escapeHtml(
                formatDuration(monthTotals.minutes, L.duration)
              )}</p>
            </div>`;
          return {
            extra: `${index === 0 ? summary : ""}${heading}`,
            cont: heading,
            rows: sorted,
          };
        })
      : [{ extra: summary, cont: "", rows }];

    const printable = blocks.length
      ? blocks
      : [{ extra: summary, rows: [] }];

    printable.forEach((block) => {
      chunkRows(block.rows, ROWS_PER_PAGE).forEach((chunk, index) => {
        const extra = index === 0 ? block.extra : block.cont || "";
        const table =
          chunk.length || index === 0
            ? tableHtml(chunk, locale, L)
            : "";
        pages.push(`${pageHead(emp.name)}${extra}${table}`);
      });
    });
  }

  if (!pages.length) {
    pages.push(
      `${pageHead("")}<p style="color:#666;">${escapeHtml(L.empty || "")}</p>`
    );
  }

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  for (let i = 0; i < pages.length; i += 1) {
    if (i > 0) pdf.addPage();
    const canvas = await captureReportPage(pages[i]);
    const imgData = canvas.toDataURL("image/png");
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgH = (canvas.height * pageW) / canvas.width;
    const fit = imgH > pageH ? pageH / imgH : 1;
    pdf.addImage(imgData, "PNG", 0, 0, pageW * fit, imgH * fit);
  }
  const safeName =
    fileName ||
    `burger-hut-hours-${monthKey || "report"}.pdf`.replace(
      /[^\w.\u0590-\u05FF\u0600-\u06FF-]+/g,
      "_"
    );
  pdf.save(safeName);
}

/** Build labels object from i18n `t`. */
export function employeeHoursPdfLabels(t) {
  return {
    monthLabel: t("workHours.pdfMonthLabel"),
    allPeriod: t("workHours.pdfAllPeriod"),
    periodHours: t("workHours.periodHoursLabel"),
    periodCost: t("workHours.periodCostLabel"),
    hourRate: t("workHours.hourRateLabel"),
    monthHours: t("workHours.monthTotalLabel"),
    monthCost: t("workHours.monthCostLabel"),
    totalEarned: t("workHours.totalEarnedLabel"),
    paid: t("workHours.paidLabel"),
    periodPaid: t("workHours.periodPaidLabel"),
    balance: t("workHours.balanceLabel"),
    colDate: t("workHours.colDate"),
    colStart: t("workHours.colStart"),
    colEnd: t("workHours.colEnd"),
    colTotal: t("workHours.colTotal"),
    colRate: t("workHours.colRate"),
    colCost: t("workHours.colCost"),
    duration: t("workHours.duration"),
    empty: t("workHours.empty"),
  };
}
