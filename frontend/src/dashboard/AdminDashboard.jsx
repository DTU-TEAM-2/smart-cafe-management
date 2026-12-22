import { useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth.js";
import { fetchRevenueStatistics, vnd } from "../billing/billingApi.js";
import FeedbackManagement from "../feedback/FeedbackManagement.jsx";
import AdminShell, { AdminIcon } from "../layout/AdminChrome.jsx";

let cachedAdminStats = null;
let cachedRevenueData = null;
let cachedInsightsData = null;

const PERIODS = [
  { key: "today", label: "Hôm nay" },
  { key: "in_week", label: "Tuần này" },
  { key: "in_month", label: "Tháng này" },
  { key: "in_year", label: "Năm nay" },
];

function formatViDate(iso) {
  if (!iso || typeof iso !== "string" || iso.length < 10) return iso || "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function compactMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "0";
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, "")} tỷ`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")} tr`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}k`;
  return String(num);
}

function niceCeil(maxNum) {
  if (maxNum <= 0) return 100_000;
  const magnitude = 10 ** Math.floor(Math.log10(maxNum));
  const scaled = maxNum / magnitude;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * magnitude;
}

function buildBuckets(daily) {
  if (!Array.isArray(daily) || daily.length === 0) return [];
  if (daily.length <= 31) {
    return daily.map((day) => ({
      key: day.date,
      shortLabel: `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}`,
      dayOnly: day.date.slice(8, 10),
      fullLabel: formatViDate(day.date),
      amount: Number(day.revenue || 0),
      rawAmount: String(day.revenue || "0"),
      billCount: Number(day.billCount || 0),
    }));
  }
  const byMonth = new Map();
  for (const day of daily) {
    const ym = day.date.slice(0, 7);
    const prev = byMonth.get(ym) || { amount: 0, billCount: 0 };
    byMonth.set(ym, {
      amount: prev.amount + Number(day.revenue || 0),
      billCount: prev.billCount + Number(day.billCount || 0),
    });
  }
  return [...byMonth.entries()].map(([ym, item]) => ({
    key: ym,
    shortLabel: `T${ym.slice(5, 7)}/${ym.slice(2, 4)}`,
    dayOnly: `T${ym.slice(5, 7)}`,
    fullLabel: `Tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)}`,
    amount: item.amount,
    rawAmount: String(Math.round(item.amount)),
    billCount: item.billCount,
  }));
}

function getPeriodBadgeLabel(daily) {
  if (!Array.isArray(daily) || daily.length === 0) return "";
  const first = daily[0]?.date || "";
  const last = daily[daily.length - 1]?.date || "";
  if (daily.length > 31) {
    const y1 = first.slice(0, 4);
    const y2 = last.slice(0, 4);
    return y1 && y2 && y1 !== y2 ? `Năm ${y1} – ${y2}` : `Năm ${y1}`;
  }
  const ym1 = first.slice(0, 7);
  const ym2 = last.slice(0, 7);
  if (ym1 && ym1 === ym2) {
    return `Tháng ${ym1.slice(5, 7)}/${ym1.slice(0, 4)}`;
  }
  if (ym1 && ym2) {
    return `T${ym1.slice(5, 7)}/${ym1.slice(0, 4)} – T${ym2.slice(5, 7)}/${ym2.slice(0, 4)}`;
  }
  return "";
}

function RevenueBarChart({ daily }) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const buckets = buildBuckets(daily);
  if (buckets.length === 0) {
    return <p className="lecker-chart-empty">Chưa có dữ liệu doanh thu trong kỳ này.</p>;
  }

  const maxRaw = Math.max(...buckets.map((b) => b.amount), 0);
  const yMax = niceCeil(maxRaw);
  const dense = buckets.length > 12;
  const width = dense ? 740 : 680;
  const height = dense ? 302 : 272;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 30;
  const padBottom = dense ? 56 : 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = plotW / buckets.length;
  const barW = Math.min(34, Math.max(9, slotW * 0.62));
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredBucket = hoveredKey ? buckets.find((b) => b.key === hoveredKey) : null;

  return (
    <div className="lecker-svg-chart-wrap">
      {hoveredBucket ? (
        <div className="lecker-chart-hover-strip" role="status">
          <span className="lecker-chart-hover-date">{hoveredBucket.fullLabel}</span>
          <strong className="lecker-chart-hover-money">{vnd(hoveredBucket.rawAmount)}</strong>
          <span className="lecker-chart-hover-bills">{hoveredBucket.billCount} hóa đơn</span>
        </div>
      ) : null}
      <svg
        className="lecker-svg-bar"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Biểu đồ cột doanh thu theo thời gian"
      >
        <defs>
          <linearGradient id="leckerBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8dc92" />
            <stop offset="55%" stopColor="#d5a953" />
            <stop offset="100%" stopColor="#9c6e26" />
          </linearGradient>
          <linearGradient id="leckerBarGradActive" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff0be" />
            <stop offset="55%" stopColor="#ecc264" />
            <stop offset="100%" stopColor="#b88430" />
          </linearGradient>
        </defs>

        {yTicks.map((ratio) => {
          const y = padTop + plotH * (1 - ratio);
          const tickVal = Math.round(yMax * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={ratio === 0 ? "rgba(213, 169, 83, 0.4)" : "rgba(213, 169, 83, 0.12)"}
                strokeDasharray={ratio === 0 ? undefined : "4 4"}
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                fill="#a69580"
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {compactMoney(tickVal)}
              </text>
            </g>
          );
        })}

        {buckets.map((bucket, idx) => {
          const xCenter = padLeft + slotW * idx + slotW / 2;
          const ratio = yMax > 0 ? bucket.amount / yMax : 0;
          const barH = bucket.amount > 0 ? Math.max(6, ratio * plotH) : 0;
          const y = padTop + plotH - barH;
          const baselineY = padTop + plotH;
          const isHovered = hoveredKey === bucket.key;

          // Avoid colliding bar-top labels when consecutive days have similar revenue heights
          let valueY = Math.max(14, y - 7);
          if (idx > 0 && barH > 0) {
            const prevAmount = buckets[idx - 1].amount;
            if (prevAmount > 0) {
              const prevY = padTop + plotH - Math.max(6, (prevAmount / yMax) * plotH);
              if (Math.abs(prevY - y) < 16 && idx % 2 === 1) {
                valueY = Math.max(12, y - 18);
              }
            }
          }

          return (
            <g
              key={bucket.key}
              className="lecker-bar-group"
              onMouseEnter={() => setHoveredKey(bucket.key)}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <title>{`${bucket.fullLabel}: ${vnd(bucket.rawAmount)} (${bucket.billCount} hóa đơn)`}</title>
              {/* Invisible full-column hit target so hovering even 0đ days shows exact date tooltip */}
              <rect
                x={padLeft + slotW * idx}
                y={padTop}
                width={slotW}
                height={plotH + padBottom}
                fill={isHovered ? "rgba(213, 169, 83, 0.06)" : "transparent"}
              />
              {barH > 0 ? (
                <>
                  <rect
                    x={xCenter - barW / 2}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={Math.min(6, barW / 2)}
                    fill={isHovered ? "url(#leckerBarGradActive)" : "url(#leckerBarGrad)"}
                  />
                  <text
                    x={xCenter}
                    y={valueY}
                    textAnchor="middle"
                    fill={isHovered ? "#fff3cb" : "#fae1aa"}
                    fontSize={dense ? "9.5" : "10.5"}
                    fontWeight="700"
                    fontFamily="Inter, sans-serif"
                  >
                    {compactMoney(bucket.amount)}
                  </text>
                </>
              ) : (
                <rect
                  x={xCenter - barW / 2}
                  y={baselineY - 2}
                  width={barW}
                  height={2}
                  rx={1}
                  fill={isHovered ? "rgba(244, 211, 134, 0.55)" : "rgba(213, 169, 83, 0.2)"}
                />
              )}

              {/* Subtle tick mark connecting bar slot to date label */}
              <line
                x1={xCenter}
                y1={baselineY}
                x2={xCenter}
                y2={baselineY + 4}
                stroke={bucket.amount > 0 || isHovered ? "rgba(244, 211, 134, 0.75)" : "rgba(213, 169, 83, 0.24)"}
              />

              {dense ? (
                <text
                  x={xCenter + 3}
                  y={baselineY + 13}
                  textAnchor="end"
                  transform={`rotate(-50 ${xCenter + 3} ${baselineY + 13})`}
                  fill={isHovered ? "#fff3cb" : bucket.amount > 0 ? "#fae1aa" : "#9d8d7a"}
                  fontSize="10"
                  fontWeight={bucket.amount > 0 || isHovered ? "700" : "500"}
                  fontFamily="Inter, sans-serif"
                >
                  {bucket.shortLabel}
                </text>
              ) : (
                <text
                  x={xCenter}
                  y={baselineY + 20}
                  textAnchor="middle"
                  fill={isHovered ? "#fff3cb" : bucket.amount > 0 ? "#fae1aa" : "#a89885"}
                  fontSize="11"
                  fontWeight={bucket.amount > 0 || isHovered ? "700" : "500"}
                  fontFamily="Inter, sans-serif"
                >
                  {bucket.shortLabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const TABLE_CHART_COLORS = [
  "#74a8e0",
  "#d5a953",
  "#68c492",
  "#e08a7c",
  "#a78bfa",
];

function splitTwoLines(text, maxLine = 11) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const full = words.join(" ");
  if (full.length <= maxLine) return [full];
  let line1 = "";
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (candidate.length > maxLine && line1) break;
    line1 = candidate;
    idx += 1;
  }
  const rest = words.slice(idx).join(" ");
  if (!rest) return [line1];
  const line2 = rest.length > maxLine + 2 ? `${rest.slice(0, maxLine + 1)}…` : rest;
  return [line1, line2];
}

function TopDishesCard({ items }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const list = Array.isArray(items) ? items.slice(0, 5) : [];
  const totalOrders = list.reduce((sum, it) => sum + Number(it.orderedQuantity || 0), 0);

  if (list.length === 0) {
    return (
      <article className="lecker-chart-card">
        <div className="lecker-chart-card-head">
          <h3>Món gọi nhiều nhất</h3>
          <span>Biểu đồ cột · Lượt gọi</span>
        </div>
        <p className="lecker-chart-empty">Chưa có dữ liệu gọi món.</p>
      </article>
    );
  }

  const maxQty = Math.max(...list.map((it) => Number(it.orderedQuantity || 0)), 1);
  const yMax = Math.max(4, Math.ceil(maxQty / 4) * 4);
  const width = 460;
  const height = 256;
  const padLeft = 34;
  const padRight = 12;
  const padTop = 26;
  const padBottom = 48;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = plotW / list.length;
  const barW = Math.min(34, Math.max(20, slotW * 0.44));
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? list[hoveredIdx] : null;

  return (
    <article className="lecker-chart-card">
      <div className="lecker-chart-card-head">
        <h3>Món gọi nhiều nhất</h3>
        <span>Biểu đồ cột · Top {list.length}</span>
      </div>
      <div className="lecker-svg-chart-wrap is-compact">
        {hovered ? (
          <div className="lecker-chart-hover-strip" role="status">
            <span className="lecker-chart-hover-date">{hovered.name}</span>
            <strong className="lecker-chart-hover-money">{hovered.orderedQuantity} lượt</strong>
            <span className="lecker-chart-hover-bills">
              {totalOrders > 0 ? `${((Number(hovered.orderedQuantity || 0) / totalOrders) * 100).toFixed(1)}%` : "0%"}
            </span>
          </div>
        ) : null}
        <svg
          className="lecker-svg-bar is-compact"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Biểu đồ cột món gọi nhiều nhất"
        >
          <defs>
            <linearGradient id="leckerDishBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5d58b" />
              <stop offset="55%" stopColor="#cfa049" />
              <stop offset="100%" stopColor="#8b6120" />
            </linearGradient>
            <linearGradient id="leckerDishBarActive" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff0be" />
              <stop offset="55%" stopColor="#e8bd61" />
              <stop offset="100%" stopColor="#ad7c2b" />
            </linearGradient>
          </defs>

          {yTicks.map((ratio) => {
            const y = padTop + plotH * (1 - ratio);
            const tickVal = Math.round(yMax * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={ratio === 0 ? "rgba(213, 169, 83, 0.36)" : "rgba(213, 169, 83, 0.12)"}
                  strokeDasharray={ratio === 0 ? undefined : "4 4"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#a69580"
                  fontSize="10.5"
                  fontFamily="Inter, sans-serif"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {list.map((item, idx) => {
            const qty = Number(item.orderedQuantity || 0);
            const xCenter = padLeft + slotW * idx + slotW / 2;
            const barH = qty > 0 ? Math.max(8, (qty / yMax) * plotH) : 0;
            const y = padTop + plotH - barH;
            const baselineY = padTop + plotH;
            const isHovered = hoveredIdx === idx;
            const lines = splitTwoLines(item.name, 11);

            return (
              <g
                key={item.id ?? item.name ?? idx}
                className="lecker-bar-group"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <title>{`${item.name}: ${qty} lượt gọi`}</title>
                <rect
                  x={padLeft + slotW * idx}
                  y={padTop}
                  width={slotW}
                  height={plotH + padBottom}
                  fill={isHovered ? "rgba(213, 169, 83, 0.06)" : "transparent"}
                />
                <rect
                  x={xCenter - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="6"
                  fill={isHovered ? "url(#leckerDishBarActive)" : "url(#leckerDishBarGrad)"}
                />
                <text
                  x={xCenter}
                  y={Math.max(14, y - 7)}
                  textAnchor="middle"
                  fill={isHovered ? "#fff4cf" : "#fae2a3"}
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="Inter, sans-serif"
                >
                  {qty}
                </text>
                {lines.map((line, lineIdx) => (
                  <text
                    key={lineIdx}
                    x={xCenter}
                    y={baselineY + 17 + lineIdx * 13}
                    textAnchor="middle"
                    fill={isHovered ? "#fff4cf" : "#d9cbb7"}
                    fontSize="10.5"
                    fontWeight={isHovered ? "700" : "500"}
                    fontFamily="Inter, sans-serif"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
    </article>
  );
}

function TopTablesCard({ tables }) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const list = Array.isArray(tables) ? tables.slice(0, 5) : [];
  const totalCount = list.reduce((sum, t) => sum + Number(t.count || 0), 0);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const segments = list.map((tbl, idx) => {
    const color = TABLE_CHART_COLORS[idx % TABLE_CHART_COLORS.length];
    const pct = totalCount > 0 ? (Number(tbl.count || 0) / totalCount) * 100 : 0;
    return { ...tbl, color, pct };
  });

  const activeSeg = hoveredKey ? segments.find((s) => s.key === hoveredKey) : null;
  let cumulativeOffset = 0;

  return (
    <article className="lecker-chart-card">
      <div className="lecker-chart-card-head">
        <h3>Bàn đặt nhiều nhất</h3>
        <span>Biểu đồ tròn · Lượt đặt</span>
      </div>
      {segments.length === 0 ? (
        <p className="lecker-chart-empty">Chưa có dữ liệu lượt đặt bàn.</p>
      ) : (
        <div className="lecker-table-donut-wrap">
          <div className="lecker-donut-ring">
            <svg viewBox="0 0 180 180" role="img" aria-label="Biểu đồ tròn bàn đặt nhiều nhất">
              <circle cx="90" cy="90" r={radius} fill="none" stroke="rgba(213, 169, 83, 0.12)" strokeWidth="22" />
              {totalCount > 0 &&
                segments.map((seg) => {
                  const dash = (seg.pct / 100) * circumference;
                  const offset = -cumulativeOffset;
                  cumulativeOffset += dash;
                  const isHovered = hoveredKey === seg.key;
                  return (
                    <circle
                      key={seg.key}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? "26" : "22"}
                      strokeDasharray={`${Math.max(0, dash - 2)} ${circumference}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 90 90)"
                      strokeLinecap="butt"
                      style={{ cursor: "pointer", transition: "stroke-width 0.16s ease, opacity 0.16s ease", opacity: hoveredKey && !isHovered ? 0.52 : 1 }}
                      onMouseEnter={() => setHoveredKey(seg.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    >
                      <title>{`${seg.name}: ${seg.count} lượt (${seg.pct.toFixed(1)}%) · ${vnd(String(seg.revenue))}`}</title>
                    </circle>
                  );
                })}
            </svg>
            <div className="lecker-donut-center">
              <strong>{activeSeg ? activeSeg.count : totalCount}</strong>
              <span>{activeSeg ? activeSeg.name : "tổng lượt"}</span>
            </div>
          </div>

          <div className="lecker-donut-legend">
            {segments.map((seg) => {
              const isHovered = hoveredKey === seg.key;
              return (
                <div
                  key={seg.key}
                  className={`lecker-table-legend-row${isHovered ? " is-active" : ""}`}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  <span className="lecker-legend-name">
                    <i style={{ background: seg.color }} aria-hidden="true" />
                    <strong>{seg.name}</strong>
                    {seg.code ? <small>{seg.code}</small> : null}
                  </span>
                  <span className="lecker-legend-val">
                    <strong>{seg.count} lượt</strong>
                    <small>{seg.pct.toFixed(0)}% · {vnd(String(seg.revenue))}</small>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}

export default function AdminDashboard({
  onNavigate,
  feedback = false,
  onFeedbackForbidden,
  layout,
  expiryNotice,
}) {
  const { user, token, logout } = useAuth();
  const statsKey = user?.id ? `${user.id}:${user.role}` : null;
  const [stats, setStats] = useState(() => (cachedAdminStats?.key === statsKey ? cachedAdminStats.data : null));

  const [revQuery, setRevQuery] = useState({ period: "in_month" });
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dateError, setDateError] = useState("");
  const [onlyActiveDays, setOnlyActiveDays] = useState(true);
  const [revLoading, setRevLoading] = useState(false);
  const [revError, setRevError] = useState("");
  const [revData, setRevData] = useState(() => (cachedRevenueData?.key === statsKey ? cachedRevenueData.data : null));
  const [insights, setInsights] = useState(() => (cachedInsightsData?.key === statsKey ? cachedInsightsData.data : { topDishes: [], topTables: [] }));

  useEffect(() => {
    if (!user && !token) {
      onNavigate("#login");
    } else if (user && user.role !== "ADMIN") {
      onNavigate("#top");
    }
  }, [user, token, onNavigate]);

  useEffect(() => {
    if (!token || user?.role !== "ADMIN" || feedback) {
      if (!token) {
        cachedAdminStats = null;
        setStats(null);
      }
      return;
    }
    const controller = new AbortController();
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
    const fetchJson = (url) =>
      fetch(url, { headers, signal: controller.signal, cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);

    Promise.all([
      fetchJson("/api/v1/admin/tables?page=0&size=1"),
      fetchJson("/api/v1/staff?page=0&size=1"),
      fetchJson("/api/v1/menu/items?page=0&size=1"),
      fetchJson("/api/v1/home/highlights"),
      fetchJson("/api/v1/bills?page=0&size=100&sort=createdAt,desc"),
    ]).then(([tablesData, staffData, menuData, highlightsData, billsData]) => {
      if (controller.signal.aborted) return;
      const summary = tablesData?.summary;
      const totalTables = summary?.totalTables ?? (typeof tablesData?.total === "number" ? tablesData.total : null);
      const occupiedTables = summary?.occupiedTables ?? null;
      const emptyTables = summary?.emptyTables ?? null;
      const maintenanceTables = summary?.maintenanceTables ?? null;
      const totalStaff = typeof staffData?.totalElements === "number" ? staffData.totalElements : null;
      const totalItems = typeof menuData?.totalElements === "number" ? menuData.totalElements : null;
      if (totalTables !== null || totalStaff !== null || totalItems !== null) {
        const nextStats = { totalTables, occupiedTables, emptyTables, maintenanceTables, totalStaff, totalItems };
        cachedAdminStats = { key: statsKey, data: nextStats };
        setStats(nextStats);
      }

      const topDishes = Array.isArray(highlightsData?.mostOrdered) ? highlightsData.mostOrdered : [];
      const billRows = Array.isArray(billsData?.content) ? billsData.content : [];
      const tableMap = new Map();
      for (const bill of billRows) {
        const code = bill.tableCode || "";
        const name = bill.tableName || code || "Khác";
        const key = code || name;
        const prev = tableMap.get(key) || { key, name, code, count: 0, revenue: 0 };
        prev.count += 1;
        const amt = Number(bill.totalAmount || 0);
        if (Number.isFinite(amt)) prev.revenue += amt;
        tableMap.set(key, prev);
      }
      const topTables = [...tableMap.values()]
        .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.revenue - a.revenue))
        .slice(0, 5);
      const nextInsights = { topDishes, topTables };
      cachedInsightsData = { key: statsKey, data: nextInsights };
      setInsights(nextInsights);
    });
    return () => controller.abort();
  }, [token, user?.role, feedback, statsKey]);

  useEffect(() => {
    if (!token || user?.role !== "ADMIN" || feedback) {
      if (!token) {
        cachedRevenueData = null;
        setRevData(null);
      }
      return;
    }
    const controller = new AbortController();
    setRevLoading(true);
    setRevError("");
    fetchRevenueStatistics({
      ...revQuery,
      authorization: `Bearer ${token}`,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        cachedRevenueData = { key: statsKey, data: res };
        setRevData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setRevError(err.message || "Chưa tải được dữ liệu thống kê doanh thu.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setRevLoading(false);
      });
    return () => controller.abort();
  }, [token, user?.role, feedback, revQuery, statsKey]);

  if (!user || user.role !== "ADMIN") {
    return null;
  }

  function handleCustomRange(event) {
    event.preventDefault();
    if (!dateFrom || !dateTo) {
      setDateError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (dateFrom > dateTo) {
      setDateError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }
    const spanDays = Math.floor((Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) / 86_400_000) + 1;
    if (!Number.isFinite(spanDays) || spanDays > 366) {
      setDateError("Khoảng thời gian thống kê tối đa 1 năm (366 ngày).");
      return;
    }
    setDateError("");
    setRevQuery({ from: dateFrom, to: dateTo });
  }

  const summary = revData?.summary;
  const dailyList = revData?.dailyRevenue ?? [];
  const tableRows = onlyActiveDays ? dailyList.filter((d) => Number(d.revenue) > 0 || Number(d.billCount) > 0) : dailyList;
  const totalRevNumber = Number(summary?.totalRevenue || 0);

  const content = (
    <div style={{ minWidth: 0 }}>
      {!feedback && (
        <header className="lecker-dash-hero">
          <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
            <span className="lecker-dash-eyebrow">Trung tâm Quản trị · LECKER</span>
            <h1>Bảng Điều Khiển Quản Lý</h1>
            <p>
              Xin chào, <strong>{user.fullName || layout?.account?.name || user.username}</strong> ({user.username})
            </p>
          </div>
          <div className="lecker-dash-actions">
            <a href="#sale" className="lecker-btn-gold">
              <AdminIcon name="sales" size={16} />
              <span>Mở bán hàng</span>
            </a>
            <button
              type="button"
              className="lecker-btn-outline"
              onClick={async () => {
                await logout();
                onNavigate("#login");
              }}
            >
              Đăng xuất
            </button>
          </div>
        </header>
      )}

      {feedback ? (
        <FeedbackManagement onForbidden={onFeedbackForbidden} />
      ) : (
        <>
          {stats && (
            <section className="lecker-kpi-grid" aria-label="Tổng quan vận hành">
              {stats.totalTables !== null && (
                <div className="lecker-kpi-card">
                  <span className="lecker-kpi-icon">
                    <AdminIcon name="table" size={20} />
                  </span>
                  <div className="lecker-kpi-meta">
                    <span className="lecker-kpi-label">Tổng số bàn</span>
                    <strong className="lecker-kpi-value">{stats.totalTables}</strong>
                    {stats.emptyTables !== null && stats.occupiedTables !== null && (
                      <span className="lecker-kpi-sub">
                        {stats.occupiedTables} đang phục vụ · {stats.emptyTables} trống
                        {stats.maintenanceTables > 0 ? ` · ${stats.maintenanceTables} bảo trì` : ""}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {stats.occupiedTables !== null && (
                <div className="lecker-kpi-card">
                  <span className="lecker-kpi-icon is-amber">
                    <AdminIcon name="sales" size={20} />
                  </span>
                  <div className="lecker-kpi-meta">
                    <span className="lecker-kpi-label">Đang phục vụ</span>
                    <strong className="lecker-kpi-value">{stats.occupiedTables}</strong>
                    <span className="lecker-kpi-sub">Phiên bàn đang mở</span>
                  </div>
                </div>
              )}
              {stats.totalStaff !== null && (
                <div className="lecker-kpi-card">
                  <span className="lecker-kpi-icon is-green">
                    <AdminIcon name="staff" size={20} />
                  </span>
                  <div className="lecker-kpi-meta">
                    <span className="lecker-kpi-label">Nhân sự hoạt động</span>
                    <strong className="lecker-kpi-value">{stats.totalStaff}</strong>
                    <span className="lecker-kpi-sub">Quản lý & Nhân viên</span>
                  </div>
                </div>
              )}
              {stats.totalItems !== null && (
                <div className="lecker-kpi-card">
                  <span className="lecker-kpi-icon">
                    <AdminIcon name="menu" size={20} />
                  </span>
                  <div className="lecker-kpi-meta">
                    <span className="lecker-kpi-label">Món trong thực đơn</span>
                    <strong className="lecker-kpi-value">{stats.totalItems}</strong>
                    <span className="lecker-kpi-sub">Đồ uống & Bánh ngọt</span>
                  </div>
                </div>
              )}
            </section>
          )}

          <section className="lecker-analytics-section" aria-labelledby="dash-analytics-title">
            <div className="lecker-analytics-toolbar">
              <div>
                <h2 id="dash-analytics-title">Thống kê doanh thu & Thu nhập</h2>
                <p className="lecker-analytics-sub">
                  {summary
                    ? `Kỳ báo cáo: ${formatViDate(summary.from)} → ${formatViDate(summary.to)} · Tính từ hóa đơn đã thanh toán`
                    : "Tổng hợp doanh thu thực tế từ hệ thống hóa đơn thanh toán"}
                </p>
              </div>
              <div className="lecker-period-pills" role="group" aria-label="Chọn kỳ thống kê nhanh">
                {PERIODS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`lecker-period-pill${revQuery.period === p.key ? " is-active" : ""}`}
                    aria-pressed={revQuery.period === p.key}
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                      setDateError("");
                      setRevQuery({ period: p.key });
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <form className="lecker-date-bar" onSubmit={handleCustomRange} noValidate>
              <label>
                <span>Từ ngày</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setDateError("");
                  }}
                />
              </label>
              <label>
                <span>Đến ngày</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setDateError("");
                  }}
                />
              </label>
              <button type="submit" className="lecker-btn-gold">
                <AdminIcon name="chart" size={15} />
                <span>Xem thống kê</span>
              </button>
            </form>

            {dateError && (
              <p className="lecker-analytics-error" role="alert">
                {dateError}
              </p>
            )}
            {revError && (
              <div className="lecker-analytics-error" role="alert">
                <span>{revError}</span>
                <button type="button" className="lecker-btn-outline" onClick={() => setRevQuery((q) => ({ ...q }))}>
                  Thử lại
                </button>
              </div>
            )}

            <div
              className="lecker-analytics-body"
              aria-busy={revLoading}
              style={revLoading && revData ? { opacity: 0.68, transition: "opacity 0.15s ease" } : { transition: "opacity 0.15s ease" }}
            >
              {summary && (
                <>
                  <div className="lecker-rev-kpis">
                    <article className="lecker-rev-kpi is-primary">
                      <span className="lecker-rev-kpi-label">Tổng doanh thu</span>
                      <strong className="lecker-rev-kpi-value">{vnd(summary.totalRevenue)}</strong>
                      <small>
                        {formatViDate(summary.from)} – {formatViDate(summary.to)}
                      </small>
                    </article>
                    <article className="lecker-rev-kpi">
                      <span className="lecker-rev-kpi-label">Hóa đơn đã thanh toán</span>
                      <strong className="lecker-rev-kpi-value">{summary.totalBills}</strong>
                      <small>Đơn hoàn tất trong kỳ</small>
                    </article>
                    <article className="lecker-rev-kpi">
                      <span className="lecker-rev-kpi-label">Giá trị trung bình / đơn</span>
                      <strong className="lecker-rev-kpi-value">{vnd(summary.averageBillAmount)}</strong>
                      <small>Mức chi tiêu bình quân mỗi bàn</small>
                    </article>
                  </div>

                  <article className="lecker-chart-card">
                    <div className="lecker-chart-card-head">
                      <div className="lecker-chart-title-group">
                        <h3>Biểu đồ doanh thu {dailyList.length > 31 ? "theo tháng" : "theo ngày"}</h3>
                        {getPeriodBadgeLabel(dailyList) ? (
                          <span className="lecker-chart-period-badge">{getPeriodBadgeLabel(dailyList)}</span>
                        ) : null}
                      </div>
                      <span>Đơn vị: VNĐ</span>
                    </div>
                    <RevenueBarChart daily={dailyList} />
                  </article>

                  <div className="lecker-rankings-grid">
                    <TopDishesCard items={insights.topDishes} />
                    <TopTablesCard tables={insights.topTables} />
                  </div>

                  <article className="lecker-chart-card lecker-daily-card">
                    <div className="lecker-chart-card-head">
                      <h3>Chi tiết doanh thu theo ngày</h3>
                      <button
                        type="button"
                        className="lecker-mini-toggle"
                        onClick={() => setOnlyActiveDays((prev) => !prev)}
                      >
                        {onlyActiveDays ? "Hiện tất cả các ngày" : "Chỉ hiện ngày có doanh thu"}
                      </button>
                    </div>
                    {tableRows.length === 0 ? (
                      <p className="lecker-chart-empty">Chưa phát sinh doanh thu trong khoảng thời gian đã chọn.</p>
                    ) : (
                      <div className="lecker-daily-scroll">
                        <table className="lecker-daily-table">
                          <thead>
                            <tr>
                              <th scope="col">Ngày</th>
                              <th scope="col">Số hóa đơn</th>
                              <th scope="col">Doanh thu</th>
                              <th scope="col">Tỷ trọng</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tableRows.map((day) => {
                              const pct = totalRevNumber > 0 ? (Number(day.revenue) / totalRevNumber) * 100 : 0;
                              return (
                                <tr key={day.date}>
                                  <td>{formatViDate(day.date)}</td>
                                  <td>{day.billCount}</td>
                                  <td className="is-money">{vnd(day.revenue)}</td>
                                  <td>{pct.toFixed(1)}%</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </article>
                </>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );

  if (layout) {
    return (
      <AdminShell
        role="ADMIN"
        activeHref={feedback ? "#admin-feedback" : "#admin"}
        layout={layout}
        expiryNotice={expiryNotice}
      >
        {content}
      </AdminShell>
    );
  }

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "32px 24px", minHeight: "80vh" }}>
      {content}
    </div>
  );
}
