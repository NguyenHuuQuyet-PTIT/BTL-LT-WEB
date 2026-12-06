import { useEffect, useId, useMemo, useRef, useState } from "react";
import Chart from "chart.js/auto";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";
import { formatDate, formatDuration, money, time } from "../lib/format";
import { ErrorNotice } from "./Common";

const RANGE_OPTIONS = [
  { value: "today", label: "Hôm nay" },
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "month", label: "Tháng này" },
  { value: "all", label: "Tất cả" },
];

const SPORT_COLOR_MAP = {
  "Bóng rổ": "#d07042",
  "Bóng đá": "#278878",
  "Cầu lông": "#7251cf",
  Tennis: "#c23c73",
  Pickleball: "#4979bb",
};
const FALLBACK_COLORS = ["#8a549e", "#487f91", "#bf655d", "#a47834"];
const LEADER_COLORS = ["#7958d3", "#cb704a", "#b4578d", "#328475", "#507fb6", "#9b6d38"];
const SHIFT_COLORS = ["#a084e2", "#e49466", "#8059cd", "#523886"];
const axisColor = "#6e627d";
const gridColor = "#eee8f3";
const tooltipColor = "#292037";

function chartMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? false
    : { duration: 740, easing: "easeOutQuart" };
}

const chartGuide = {
  id: "revenueGuide",
  beforeDatasetsDraw(chart) {
    const active = chart.getActiveElements()[0];
    if (!active) return;
    const { ctx, chartArea, scales } = chart;
    const x = scales.x.getPixelForValue(active.index);
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#ac91e3";
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

const PAY_BADGES = {
  unpaid: { text: "Chưa thanh toán", cls: "unpaid" },
  pending_review: { text: "Chờ xác nhận", cls: "pending" },
  paid: { text: "Đã thanh toán", cls: "paid" },
};

function getSportColor(sport, index) {
  return SPORT_COLOR_MAP[sport] || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

function formatCompactMoney(value) {
  const num = Number(value || 0);
  if (num >= 1000000) {
    const tr = num / 1000000;
    return `${Number.isInteger(tr) ? tr : tr.toFixed(1).replace(".", ",")}tr`;
  }
  if (num >= 1000) return `${Math.round(num / 1000)}k`;
  return String(num);
}

function shiftIsoDate(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function buildPaddedDailySeries(dailySeries = []) {
  if (!dailySeries.length) return [];
  if (dailySeries.length >= 7) return dailySeries;
  const byDate = new Map(dailySeries.map((item) => [item.date, item]));
  const lastDate = dailySeries[dailySeries.length - 1].date;
  const padded = [];
  for (let delta = -6; delta <= 0; delta++) {
    const date = shiftIsoDate(lastDate, delta);
    padded.push(byDate.get(date) || { date, revenue: 0, bookings: 0 });
  }
  return padded;
}

function Sparkline({ values = [], color = "#38bdf8", fillIdPrefix = "spk", kind = "area" }) {
  const rawId = useId().replace(/:/g, "");
  const gradId = `${fillIdPrefix}-${rawId}`;
  const clean = values.length >= 2 ? values : [0, ...(values.length ? values : [0])];
  const width = 120;
  const height = 36;
  const max = Math.max(...clean, 1);
  if (kind === "bars") {
    const slice = clean.slice(-7);
    const barW = 10;
    const gap = 6;
    const startX = width - slice.length * (barW + gap) + gap;
    return (
      <svg className="rev-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {slice.map((val, idx) => {
          const barH = Math.max(4, Math.round((val / max) * (height - 6)));
          return (
            <rect
              key={idx}
              x={startX + idx * (barW + gap)}
              y={height - barH - 2}
              width={barW}
              height={barH}
              rx={3}
              fill={color}
              opacity={val > 0 ? 0.92 : 0.22}
            />
          );
        })}
      </svg>
    );
  }
  const points = clean.map((val, idx) => {
    const x = Math.round((idx / (clean.length - 1)) * (width - 8) + 4);
    const y = Math.round(height - 5 - (val / max) * (height - 12));
    return [x, y];
  });
  const linePath = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ");
  const areaPath = `${linePath} L${points[points.length - 1][0]} ${height} L${points[0][0]} ${height} Z`;
  return (
    <svg className="rev-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.34" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="3" fill={color} />
    </svg>
  );
}

function downloadCsv({ rows, range }) {
  const header = ["Mã đơn", "Sân", "Sân con", "Khách hàng", "Ngày", "Giờ", "Thanh toán", "Số tiền (VND)"];
  const lines = [header, ...rows.map((b) => [
    b.bookingCode || "",
    b.court?.name || "",
    b.subCourt || "",
    b.user?.name || "",
    formatDate(b.date),
    time(b.startMinute),
    PAY_BADGES[b.paymentStatus || "unpaid"]?.text || "Chưa thanh toán",
    String(b.price ?? 0),
  ])].map((cols) => cols.map((cell) => {
    const text = String(cell);
    const safe = /^[\t\r\n]|^\s*[=+@-]/u.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  }).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bao-cao-doanh-thu-${range}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RevenueDashboard({
  admin = false,
  courts = [],
  courtId = "",
  onCourtChange,
  range = "all",
  onRangeChange,
  data,
  error,
}) {
  const [chartMode, setChartMode] = useState("combo");
  const [txFilter, setTxFilter] = useState("all");
  const heroCanvasRef = useRef(null);
  const sportCanvasRef = useRef(null);
  const shiftCanvasRef = useRef(null);

  // Identical polling results keep the charts and their hover state in place.
  const dailyJson = JSON.stringify(data?.dailySeries || []);
  const sportsJson = JSON.stringify(data?.sportBreakdown || []);
  const shiftsJson = JSON.stringify(data?.shiftBreakdown || []);
  const paddedDaily = useMemo(() => {
    const days = JSON.parse(dailyJson);
    return range === "today" ? days : buildPaddedDailySeries(days);
  }, [dailyJson, range]);
  const sportBreakdown = useMemo(() => JSON.parse(sportsJson), [sportsJson]);
  const courtBreakdown = (data?.courtBreakdown || []).slice(0, 6);
  const shiftBreakdown = useMemo(() => JSON.parse(shiftsJson), [shiftsJson]);
  const recentBookings = data?.recent || [];

  const totalRevenue = Number(data?.estimatedRevenue || 0);
  const paidRevenue = Number(data?.paidRevenue || 0);
  const pendingRevenue = Number(data?.pendingRevenue ?? Math.max(0, totalRevenue - paidRevenue));
  const totalBookings = Number(data?.totalBookings || 0);
  const paidBookings = Number(data?.paidBookings || 0);
  const collectionRate = totalRevenue > 0 ? Math.floor((paidRevenue / totalRevenue) * 100) : 0;
  const avgPerSlot = totalBookings > 0 ? Math.round(totalRevenue / totalBookings) : 0;
  const maxCourtRevenue = Math.max(...courtBreakdown.map((c) => Number(c.revenue || 0)), 1);

  const peakDay = paddedDaily.reduce(
    (best, item) => (Number(item.revenue || 0) > Number(best?.revenue || 0) ? item : best),
    null,
  );

  const filteredTx = recentBookings.filter((b) => {
    if (txFilter === "paid") return b.paymentStatus === "paid";
    if (txFilter === "unpaid") return b.paymentStatus !== "paid";
    return true;
  });

  useEffect(() => {
    if (!heroCanvasRef.current || !paddedDaily.length) return;
    const ctx = heroCanvasRef.current.getContext("2d");
    const barGrad = ctx.createLinearGradient(0, 0, 0, 290);
    barGrad.addColorStop(0, "#7652d3");
    barGrad.addColorStop(1, "#c1abf2");

    const areaGrad = ctx.createLinearGradient(0, 0, 0, 290);
    areaGrad.addColorStop(0, "#9c76e16b");
    areaGrad.addColorStop(1, "#9c76e100");

    const labels = paddedDaily.map((d) => `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`);
    const datasets = [];
    if (chartMode === "combo") {
      datasets.push(
        {
          type: "bar",
          order: 1,
          label: "Doanh thu (đ)",
          data: paddedDaily.map((d) => Number(d.revenue || 0)),
          backgroundColor: barGrad,
          hoverBackgroundColor: "#5c3aaf",
          borderRadius: { topLeft: 8, topRight: 8 },
          borderSkipped: false,
          maxBarThickness: 32,
          yAxisID: "y",
        },
        {
          type: "line",
          order: 0,
          label: "Số khung giờ",
          data: paddedDaily.map((d) => Number(d.bookings || 0)),
          borderColor: "#cb6036",
          backgroundColor: "#ffffff",
          pointBackgroundColor: "#ffffff",
          pointBorderColor: "#cb6036",
          pointBorderWidth: 2.5,
          borderWidth: 2.8,
          pointRadius: 4.5,
          pointHoverRadius: 6,
          tension: 0.35,
          yAxisID: "y1",
        },
      );
    } else if (chartMode === "revenue") {
      datasets.push({
        type: "line",
        label: "Doanh thu (đ)",
        data: paddedDaily.map((d) => Number(d.revenue || 0)),
        borderColor: "#6b46c1",
        backgroundColor: areaGrad,
        fill: true,
        borderWidth: 3,
        pointBackgroundColor: "#ffffff",
        pointBorderColor: "#6b46c1",
        pointBorderWidth: 2.5,
        pointRadius: 5,
        tension: 0.36,
        yAxisID: "y",
      });
    } else {
      datasets.push({
        type: "bar",
        label: "Số khung giờ",
        data: paddedDaily.map((d) => Number(d.bookings || 0)),
        backgroundColor: "#e58e62",
        hoverBackgroundColor: "#b9522c",
        borderRadius: { topLeft: 8, topRight: 8 },
        borderSkipped: false,
        maxBarThickness: 32,
        yAxisID: "y",
      });
    }

    const scales = {
      x: {
        grid: { display: false },
        ticks: { maxTicksLimit: 10, font: { family: "Be Vietnam Pro", size: 11, weight: "500" }, color: axisColor },
      },
      y: {
        position: "left",
        beginAtZero: true,
        border: { display: false },
        grid: { color: gridColor },
        ticks: {
          padding: 6,
          font: { family: "Be Vietnam Pro", size: 11 },
          color: axisColor,
          ...(chartMode === "bookings"
            ? { stepSize: 1, precision: 0 }
            : { callback: (v) => formatCompactMoney(v) }),
        },
      },
    };
    if (chartMode === "combo") {
      scales.y1 = {
        position: "right",
        beginAtZero: true,
        suggestedMax: 3,
        border: { display: false },
        grid: { drawOnChartArea: false },
        ticks: {
          padding: 8,
          stepSize: 1,
          precision: 0,
          font: { family: "Be Vietnam Pro", size: 11, weight: "600" },
          color: "#a84926",
        },
      };
    }

    const chart = new Chart(ctx, {
      type: chartMode === "revenue" ? "line" : "bar",
      data: { labels, datasets },
      plugins: [chartGuide],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: chartMotion(),
        layout: { padding: { left: 4, right: 14, top: 6, bottom: 2 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              boxWidth: 10,
              padding: 14,
              usePointStyle: true,
              sort: (left, right) => left.datasetIndex - right.datasetIndex,
              color: axisColor,
              font: { family: "Be Vietnam Pro", size: 12, weight: "600" },
            },
          },
          tooltip: {
            backgroundColor: tooltipColor,
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              title: (items) => formatDate(paddedDaily[items[0]?.dataIndex ?? 0]?.date || ""),
              label: (ctxItem) =>
                ctxItem.dataset.label.includes("Doanh thu")
                  ? ` Doanh thu: ${money(ctxItem.parsed.y)}`
                  : ` Khung giờ: ${ctxItem.parsed.y}`,
            },
          },
        },
        scales,
      },
    });
    return () => chart.destroy();
  }, [paddedDaily, chartMode]);

  useEffect(() => {
    if (!sportCanvasRef.current || !sportBreakdown.length) return;
    const ctx = sportCanvasRef.current.getContext("2d");
    const chart = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: sportBreakdown.map((s) => s.sport),
        datasets: [
          {
            data: sportBreakdown.map((s) => Number(s.revenue || 0)),
            backgroundColor: sportBreakdown.map((s, idx) => getSportColor(s.sport, idx)),
            borderWidth: 3,
            borderColor: "#ffffff",
            borderRadius: 4,
            hoverOffset: 7,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: chartMotion(),
        cutout: "72%",
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipColor,
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              label: (ctxItem) => {
                const item = sportBreakdown[ctxItem.dataIndex];
                const pct = totalRevenue ? Math.round((Number(item.revenue || 0) / totalRevenue) * 100) : 0;
                return ` ${item.sport}: ${money(item.revenue)} (${pct}%)`;
              },
            },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [sportBreakdown, totalRevenue]);

  useEffect(() => {
    if (!shiftCanvasRef.current || !shiftBreakdown.some((s) => s.bookings > 0)) return;
    const ctx = shiftCanvasRef.current.getContext("2d");
    const valueLabels = {
      id: "shiftValLabels",
      afterDatasetsDraw(chart) {
        const { ctx: c } = chart;
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length) return;
        c.save();
        c.font = "600 11px 'Be Vietnam Pro', sans-serif";
        c.fillStyle = tooltipColor;
        c.textAlign = "center";
        c.textBaseline = "bottom";
        meta.data.forEach((bar, idx) => {
          const val = Number(chart.data.datasets[0].data[idx] || 0);
          if (val > 0) c.fillText(formatCompactMoney(val), bar.x, bar.y - 5);
        });
        c.restore();
      },
    };
    const chart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: shiftBreakdown.map((s) => s.label),
        datasets: [
          {
            label: "Doanh thu (đ)",
            data: shiftBreakdown.map((s) => Number(s.revenue || 0)),
            backgroundColor: SHIFT_COLORS,
            borderRadius: { topLeft: 8, topRight: 8 },
            borderSkipped: false,
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: chartMotion(),
        layout: { padding: { top: 22, left: 4, right: 8 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipColor,
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              title: (items) => {
                const item = shiftBreakdown[items[0]?.dataIndex ?? 0];
                return `Ca ${item.label} (${item.range})`;
              },
              label: (ctxItem) => {
                const item = shiftBreakdown[ctxItem.dataIndex];
                return ` ${money(item.revenue)} (${item.bookings} khung)`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: "Be Vietnam Pro", size: 12, weight: "600" }, color: axisColor },
          },
          y: {
            beginAtZero: true,
            grace: "18%",
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              font: { family: "Be Vietnam Pro", size: 11 },
              color: axisColor,
              callback: (v) => formatCompactMoney(v),
            },
          },
        },
      },
      plugins: [valueLabels],
    });
    return () => chart.destroy();
  }, [shiftBreakdown]);

  const dailyRevSpark = paddedDaily.map((d) => Number(d.revenue || 0));
  const dailySlotSpark = paddedDaily.map((d) => Number(d.bookings || 0));
  const hasAnyChartData =
    paddedDaily.length > 0 || courtBreakdown.length > 0 || sportBreakdown.length > 0;

  return (
    <div className="container page-space page-enter revenue-page">
      <div className="rev-header">
        <div className="page-heading">
          <h1>Trung tâm doanh thu</h1>
          <p>{admin ? "Báo cáo toàn hệ thống theo ngày chơi, giờ Việt Nam." : "Báo cáo sân của bạn theo ngày chơi, giờ Việt Nam."} Doanh thu dự kiến gồm cả các lượt giữ chỗ còn hạn.</p>
        </div>

        <div className="rev-controls">
          <div className="rev-segmented" role="group" aria-label="Khoảng thời gian">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={range === opt.value ? "active" : ""}
                aria-pressed={range === opt.value}
                onClick={() => onRangeChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="rev-court-filter"><select
            className="rev-court-select"
            aria-label="Lọc theo sân"
            value={courtId}
            onChange={(e) => onCourtChange(e.target.value)}
          >
            <option value="">Tất cả sân</option>
            {courts.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}{c.active === false ? " (đã ẩn)" : ""}
              </option>
            ))}
          </select><ChevronDown size={16} aria-hidden="true" /></div>
          <button
            type="button"
            className="button button-secondary rev-export-btn"
            disabled={!recentBookings.length}
            onClick={() => downloadCsv({ rows: recentBookings, range })}
          >
            <Download size={15} /> Xuất CSV
          </button>
        </div>
      </div>

      {error ? (
        <ErrorNotice message={error} />
      ) : !data ? (
        <div className="skeleton skeleton-detail" />
      ) : (
        <>
          <div className="rev-kpi-grid">
            <article className="rev-kpi-card rev-kpi-hero">
              <div className="rev-kpi-top">
                <span className="rev-kpi-label">ĐÃ THANH TOÁN</span>
                <span className="rev-trend-pill is-light">
                  <CheckCircle2 size={12} /> {collectionRate}% đã thu
                </span>
              </div>
              <strong className="rev-kpi-val rev-num">{money(paidRevenue)}</strong>
              <div className="rev-kpi-foot">
                <span>{paidBookings} khung đã đối soát</span>
                <span className="rev-collection-ring" style={{ "--rate": `${collectionRate}%` }} aria-hidden="true" />
              </div>
            </article>

            <article className="rev-kpi-card">
              <div className="rev-kpi-top">
                <span className="rev-kpi-label">DOANH THU DỰ KIẾN</span>
                <span className="rev-icon-pill indigo">
                  <Wallet size={15} />
                </span>
              </div>
              <strong className="rev-kpi-val rev-num">{money(totalRevenue)}</strong>
              <div className="rev-kpi-foot">
                <span>Chờ thu: {money(pendingRevenue)}</span>
                <Sparkline values={dailyRevSpark} color="#7956cc" fillIdPrefix="est" />
              </div>
            </article>

            <article className="rev-kpi-card">
              <div className="rev-kpi-top">
                <span className="rev-kpi-label">KHUNG GIỜ CÒN HIỆU LỰC</span>
                <span className="rev-icon-pill orange">
                  <CalendarDays size={15} />
                </span>
              </div>
              <strong className="rev-kpi-val rev-num">{totalBookings}</strong>
              <div className="rev-kpi-foot">
                <span>Tổng thời lượng: {formatDuration(totalBookings)}</span>
                <Sparkline values={dailySlotSpark} color="#ca6c43" kind="bars" fillIdPrefix="slot" />
              </div>
            </article>

            <article className="rev-kpi-card">
              <div className="rev-kpi-top">
                <span className="rev-kpi-label">TRUNG BÌNH / KHUNG</span>
                <span className="rev-icon-pill violet">
                  <TrendingUp size={15} />
                </span>
              </div>
              <strong className="rev-kpi-val rev-num">{money(avgPerSlot)}</strong>
              <div className="rev-kpi-foot rev-kpi-progress">
                <span>Khung đã thanh toán: {paidBookings}/{totalBookings}</span>
                <div className="rev-mini-bar">
                  <i style={{ width: `${collectionRate}%` }} />
                </div>
              </div>
            </article>
          </div>

          {!hasAnyChartData ? (
            <div className="empty-state">
              <span className="empty-icon">
                <TrendingUp size={24} />
              </span>
              <h2>Chưa có giao dịch trong khoảng thời gian này</h2>
              <p>Thử chọn khoảng thời gian rộng hơn hoặc bỏ lọc theo sân để xem báo cáo.</p>
            </div>
          ) : (
            <>
              <div className="rev-hero-grid">
                <section className="panel chart-card">
                  <div className="rev-card-head">
                    <div>
                      <h2>Diễn biến doanh thu &amp; lưu lượng</h2>
                      <p>Doanh thu dự kiến và số khung giờ theo ngày chơi.</p>
                    </div>
                    <div className="rev-card-tools">
                      {peakDay && Number(peakDay.revenue || 0) > 0 && (
                        <span className="rev-peak-pill">
                          <Sparkles size={13} /> Cao điểm {peakDay.date.slice(8, 10)}/{peakDay.date.slice(5, 7)} ·{" "}
                          <b>{formatCompactMoney(peakDay.revenue)}</b>
                        </span>
                      )}
                      <div className="rev-mode-tabs" role="tablist" aria-label="Chế độ biểu đồ">
                        {[
                          ["combo", "Kết hợp"],
                          ["revenue", "Doanh thu"],
                          ["bookings", "Lượt đặt"],
                        ].map(([id, text]) => (
                          <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={chartMode === id}
                            className={chartMode === id ? "active" : ""}
                            onClick={() => setChartMode(id)}
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="rev-hero-canvas">
                    <canvas ref={heroCanvasRef} role="img" aria-label="Biểu đồ doanh thu và lượt đặt từng ngày" />
                  </div>
                </section>

                <section className="panel chart-card rev-side-panel">
                  <div className="rev-health-block">
                    <div className="rev-health-head">
                      <h3>Tình trạng thanh toán</h3>
                      <strong className="rev-num">{collectionRate}%</strong>
                    </div>
                    <div className="rev-health-bar" aria-label="Tỷ lệ đã thanh toán">
                      <span className="paid" style={{ width: `${collectionRate}%` }} />
                    </div>
                    <div className="rev-health-meta">
                      <span><i className="dot-paid" /> Đã thanh toán: <b className="rev-num">{money(paidRevenue)}</b></span>
                      <span><i className="dot-pending" /> Chưa thu: <b className="rev-num">{money(pendingRevenue)}</b></span>
                    </div>
                  </div>

                  <div className="list-divider" />

                  <div className="chart-head">
                    <div>
                      <h2>Cơ cấu theo môn thể thao</h2>
                      <p>Phân bổ tỷ trọng doanh thu từng bộ môn.</p>
                    </div>
                  </div>
                  <div className="rev-doughnut-box">
                    <canvas ref={sportCanvasRef} role="img" aria-label="Tỷ trọng doanh thu theo môn thể thao" />
                    <div className="rev-doughnut-center">
                      <small>Tổng</small>
                      <strong className="rev-num">{formatCompactMoney(totalRevenue)}</strong>
                    </div>
                  </div>
                  <div className="sport-legend-list">
                    {sportBreakdown.map((item, idx) => {
                      const pct = totalRevenue ? Math.round((Number(item.revenue || 0) / totalRevenue) * 100) : 0;
                      return (
                        <div className="sport-legend-row" key={item.sport}>
                          <div className="sport-legend-name">
                            <span
                              className="sport-dot"
                              style={{ backgroundColor: getSportColor(item.sport, idx) }}
                            />
                            <strong>{item.sport}</strong>
                            <span className="sport-pct-pill">{pct}%</span>
                          </div>
                          <div className="sport-legend-val rev-num">
                            <strong>{money(item.revenue)}</strong>
                            <small>{item.bookings} khung</small>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              <div className="rev-secondary-grid">
                <section className="panel chart-card">
                  <div className="rev-card-head">
                    <div>
                      <h2>Bảng xếp hạng top sân</h2>
                      <p>Doanh thu và tỷ trọng đóng góp của các địa điểm dẫn đầu.</p>
                    </div>
                    <span className="rev-badge-soft">
                      <Trophy size={13} /> Top {courtBreakdown.length}
                    </span>
                  </div>
                  <div className="rev-leaderboard">
                    {courtBreakdown.map((court, idx) => {
                      const rev = Number(court.revenue || 0);
                      const barPct = Math.round((rev / maxCourtRevenue) * 100);
                      const sharePct = totalRevenue > 0 ? Math.round((rev / totalRevenue) * 100) : 0;
                      return (
                        <div className="rev-leader-row" key={court.courtId}>
                          <div className="rev-leader-top">
                            <div className="rev-leader-title">
                              <span className={`rev-rank-badge rank-${idx + 1}`}>#{idx + 1}</span>
                              <strong>{court.name}</strong>
                            </div>
                            <div className="rev-leader-metrics rev-num">
                              <span>{court.bookings} khung · {sharePct}%</span>
                              <strong>{money(rev)}</strong>
                            </div>
                          </div>
                          <div className="rev-leader-track">
                            <div
                              className="rev-leader-fill"
                              style={{
                                width: `${barPct}%`,
                                "--rank-color": LEADER_COLORS[idx % LEADER_COLORS.length],
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="panel chart-card">
                  <div className="rev-card-head">
                    <div>
                      <h2>Khung giờ vàng theo ca</h2>
                      <p>So sánh doanh thu giữa ca sáng, trưa, chiều và tối.</p>
                    </div>
                    <span className="rev-badge-soft">
                      <Clock3 size={13} /> 4 ca/ngày
                    </span>
                  </div>
                  <div className="rev-shift-canvas">
                    <canvas ref={shiftCanvasRef} role="img" aria-label="Doanh thu theo ca trong ngày" />
                  </div>
                  <div className="rev-shift-pills">
                    {shiftBreakdown.map((s, idx) => (
                      <div className="rev-shift-item" key={s.key}>
                        <span className="sport-dot" style={{ backgroundColor: SHIFT_COLORS[idx] }} />
                        <div>
                          <strong>{s.label}</strong>
                          <small>{s.range}</small>
                        </div>
                        <span className="rev-shift-count rev-num">{s.bookings} khung</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {recentBookings.length > 0 && (
            <section className="panel management-table-panel">
              <div className="rev-tx-head">
                <div>
                  <h2>Giao dịch gần đây</h2>
                  <p>{filteredTx.length} lượt hiển thị theo bộ lọc hiện tại.</p>
                </div>
                <div className="rev-tx-filters" role="group" aria-label="Lọc trạng thái thanh toán">
                  {[
                    ["all", `Tất cả (${recentBookings.length})`],
                    ["paid", "Đã thanh toán"],
                    ["unpaid", "Chờ / chưa TT"],
                  ].map(([id, text]) => (
                    <button
                      key={id}
                      type="button"
                      className={txFilter === id ? "active" : ""}
                      onClick={() => setTxFilter(id)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
              {filteredTx.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Mã đơn / sân</th>
                        <th>Khách hàng</th>
                        <th>Thời gian chơi</th>
                        <th>Thanh toán</th>
                        <th className="rev-th-right">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTx.map((b) => {
                        const pay = PAY_BADGES[b.paymentStatus || "unpaid"] || PAY_BADGES.unpaid;
                        const customerName = b.user?.name || "Khách đặt sân";
                        return (
                          <tr key={b._id}>
                            <td>
                              {b.bookingCode && <span className="booking-code-pill">{b.bookingCode}</span>}{" "}
                              <strong>{b.court?.name || "—"}</strong>
                              {b.subCourt && <small className="subcourt-inline"> ({b.subCourt})</small>}
                            </td>
                            <td>
                              <span className="rev-customer-cell">
                                <span className="rev-mini-avatar">{customerName.charAt(0).toUpperCase()}</span>
                                {customerName}
                              </span>
                            </td>
                            <td>{formatDate(b.date)} · {time(b.startMinute)}</td>
                            <td><span className={`pay-badge ${pay.cls}`}>{pay.text}</span></td>
                            <td className="rev-td-right rev-num"><strong>{money(b.price)}</strong></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">Không có giao dịch nào thuộc trạng thái này.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
