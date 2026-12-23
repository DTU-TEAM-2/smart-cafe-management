import { useState } from "react";
import { useSalesResource, vnd } from "./salesApi.js";

const periods = [["today", "Hôm nay"], ["in_week", "Tuần này"], ["in_month", "Tháng này"], ["in_year", "Năm nay"]];
const MAX_RANGE_DAYS = 366;

function formatViDate(iso) {
  if (!iso || typeof iso !== "string" || iso.length < 10) return iso || "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function daysBetween(fromIso, toIso) {
  const start = Date.parse(`${fromIso}T00:00:00Z`);
  const end = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return Infinity;
  return Math.floor((end - start) / 86_400_000) + 1;
}

function buildChartBars(days) {
  if (days.length <= 31) {
    return days.map((day) => ({
      key: day.date,
      label: day.date.slice(8),
      title: `${formatViDate(day.date)}: ${vnd(day.revenue)} (${day.billCount} hóa đơn)`,
      revenue: BigInt(day.revenue),
    }));
  }
  const byMonth = new Map();
  for (const day of days) {
    const ym = day.date.slice(0, 7);
    const prev = byMonth.get(ym) || { revenue: 0n, billCount: 0 };
    byMonth.set(ym, { revenue: prev.revenue + BigInt(day.revenue), billCount: prev.billCount + Number(day.billCount || 0) });
  }
  return [...byMonth.entries()].map(([ym, bucket]) => ({
    key: ym,
    label: `${ym.slice(5)}/${ym.slice(2, 4)}`,
    title: `Tháng ${ym.slice(5)}/${ym.slice(0, 4)}: ${vnd(bucket.revenue.toString())} (${bucket.billCount} hóa đơn)`,
    revenue: bucket.revenue,
  }));
}

export function LoadState({ resource }) {
  if (resource.loading) return <p role="status">Đang tải dữ liệu…</p>;
  if (resource.error) return <div role="alert" className="sale-error"><p>{resource.error.message}</p>
    <button type="button" onClick={resource.reload}>Thử lại</button></div>;
  return null;
}

export default function IncomePanel({ authorization, credentials }) {
  const [period, setPeriod] = useState("today");
  const [query, setQuery] = useState("period=today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dateError, setDateError] = useState("");
  const resource = useSalesResource(`/api/v1/income?${query}`, authorization, credentials);
  const week = useSalesResource(period === "today" ? "/api/v1/income?period=in_week" : null, authorization, credentials);
  const data = resource.data;
  const chart = period === "today" ? week.data : data;
  const days = chart?.dailyRevenue ?? [];
  const bars = buildChartBars(days);
  const maximum = bars.reduce((max, item) => item.revenue > max ? item.revenue : max, 1n);
  return <>
    <h1>Thu nhập</h1>
    <p className="sale-muted">Doanh thu từ hóa đơn đã xác nhận thanh toán · Giờ Việt Nam</p>
    <div className="sale-panel">
      <div className="sale-periods" role="group" aria-label="Kỳ thu nhập">{periods.map(([key, label]) => <button type="button"
        aria-pressed={period === key} key={key} onClick={() => { setPeriod(key); setQuery(`period=${key}`); setDateError(""); setFrom(""); setTo(""); }}>{label}</button>)}</div>
      <form className="sale-date-form" noValidate onSubmit={event => {
        event.preventDefault();
        if (!from || !to) { setDateError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc."); return; }
        if (from > to) { setDateError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc."); return; }
        if (daysBetween(from, to) > MAX_RANGE_DAYS) { setDateError("Khoảng thời gian thống kê tối đa 1 năm (366 ngày)."); return; }
        setDateError(""); setPeriod("custom"); setQuery(new URLSearchParams({ from, to }).toString());
      }}>
        <label>Từ ngày<input type="date" required value={from} onChange={event => { setFrom(event.target.value); setDateError(""); }} aria-invalid={Boolean(dateError)} aria-describedby={dateError ? "sale-date-error" : undefined} /></label>
        <label>Đến ngày<input type="date" required value={to} onChange={event => { setTo(event.target.value); setDateError(""); }} aria-invalid={Boolean(dateError)} aria-describedby={dateError ? "sale-date-error" : undefined} /></label>
        <button className="sale-primary" type="submit">Tính thu nhập</button>
      </form>
      {dateError && <p className="sale-error" id="sale-date-error" role="alert">{dateError}</p>}
    </div>
    <LoadState resource={resource} />
    {data && <div className="sale-metrics">
      <div className="sale-panel"><h2>{period === "today" ? "Doanh thu hôm nay" : "Doanh thu trong kỳ"}</h2><strong>{vnd(data.totalAmount)}</strong></div>
      <div className="sale-panel"><h2>Hóa đơn</h2><strong>{data.billCount}</strong></div>
      <div className="sale-panel"><h2>Giá trị trung bình</h2><strong>{vnd(data.averageBillAmount)}</strong></div>
    </div>}
    {period === "today" && <LoadState resource={week} />}
    {chart && <section className="sale-panel" aria-labelledby="revenue-chart-title">
      <h2 id="revenue-chart-title">Biểu đồ doanh thu</h2>
      <p className="sale-muted">{formatViDate(chart.from)} đến {formatViDate(chart.to)}{days.length > 31 ? " (gom theo tháng)" : ""}</p>
      {bars.length > 0 && <div className="sale-chart" aria-hidden="true">{bars.map(bar => <div key={bar.key} title={bar.title}>
        <span style={{ height: `${Number(bar.revenue * 100n / maximum)}%` }} />
        <small>{bar.label}</small>
      </div>)}</div>}
      <details><summary>Số liệu doanh thu theo ngày</summary><div className="sale-table-wrap"><table>
        <thead><tr><th scope="col">Ngày</th><th scope="col">Hóa đơn</th><th scope="col">Doanh thu</th></tr></thead>
        <tbody>{days.map(day => <tr key={day.date}><td>{formatViDate(day.date)}</td><td>{day.billCount}</td><td>{vnd(day.revenue)}</td></tr>)}</tbody>
      </table></div></details>
    </section>}
  </>;
}
