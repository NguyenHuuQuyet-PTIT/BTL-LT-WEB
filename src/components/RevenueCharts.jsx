import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
import { TrendingUp } from "lucide-react";
import { formatDate, money } from "../lib/format";

const SPORT_COLOR_MAP = {
  "Bóng rổ": "#f97316",
  "Bóng đá": "#10b981",
  "Cầu lông": "#3b82f6",
  Tennis: "#eab308",
  Pickleball: "#8b5cf6",
};
const FALLBACK_SPORT_COLORS = ["#ec4899", "#06b6d4", "#14b8a6", "#f43f5e"];
const COURT_BAR_COLORS = [
  "#3b82f6",
  "#f97316",
  "#8b5cf6",
  "#10b981",
  "#ec4899",
  "#eab308",
  "#06b6d4",
  "#ef4444",
];

function getSportColor(sport, index) {
  return SPORT_COLOR_MAP[sport] || FALLBACK_SPORT_COLORS[index % FALLBACK_SPORT_COLORS.length];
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

function wrapCourtLabel(name, maxLineLen = 17) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "Sân thể thao";
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxLineLen) {
      current = candidate;
    } else if (!current) {
      lines.push(`${word.slice(0, maxLineLen - 1)}…`);
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length === 1) return lines[0];
  if (lines.length > 2) {
    const rest = lines.slice(1).join(" ");
    return [
      lines[0],
      rest.length > maxLineLen ? `${rest.slice(0, maxLineLen - 1)}…` : rest,
    ];
  }
  if (lines[1].length > maxLineLen) {
    lines[1] = `${lines[1].slice(0, maxLineLen - 1)}…`;
  }
  return lines;
}

function shiftIsoDate(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function buildPaddedDailySeries(dailySeries) {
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

export function RevenueCharts({
  dailySeries = [],
  courtBreakdown = [],
  sportBreakdown = [],
  showEmpty = false,
}) {
  const dailyRef = useRef(null);
  const courtRef = useRef(null);
  const sportRef = useRef(null);

  const paddedDaily = buildPaddedDailySeries(dailySeries);
  const topCourts = courtBreakdown.slice(0, 8);
  const totalSportRevenue = sportBreakdown.reduce(
    (sum, item) => sum + Number(item.revenue || 0),
    0,
  );

  useEffect(() => {
    if (!dailyRef.current || !paddedDaily.length) return;
    const ctx = dailyRef.current.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, 290);
    gradient.addColorStop(0, "rgba(79, 70, 229, 0.94)");
    gradient.addColorStop(1, "rgba(14, 165, 233, 0.72)");

    const chart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: paddedDaily.map((d) => `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`),
        datasets: [
          {
            type: "bar",
            label: "Doanh thu (đ)",
            data: paddedDaily.map((d) => Number(d.revenue || 0)),
            backgroundColor: gradient,
            hoverBackgroundColor: "rgba(67, 56, 202, 1)",
            borderRadius: { topLeft: 8, topRight: 8 },
            borderSkipped: false,
            maxBarThickness: 36,
            yAxisID: "y",
          },
          {
            type: "line",
            label: "Số khung giờ",
            data: paddedDaily.map((d) => Number(d.bookings || 0)),
            borderColor: "#f97316",
            backgroundColor: "#ffffff",
            pointBackgroundColor: "#ffffff",
            pointBorderColor: "#f97316",
            pointBorderWidth: 2.5,
            borderWidth: 2.8,
            pointRadius: 4.5,
            pointHoverRadius: 6,
            tension: 0.35,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              boxWidth: 10,
              padding: 16,
              usePointStyle: true,
              color: "#334155",
              font: { family: "Be Vietnam Pro", size: 12, weight: "600" },
            },
          },
          tooltip: {
            backgroundColor: "#0f172a",
            padding: 12,
            cornerRadius: 10,
            titleFont: { family: "Be Vietnam Pro", size: 12, weight: "700" },
            bodyFont: { family: "Be Vietnam Pro", size: 12 },
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex ?? 0;
                return formatDate(paddedDaily[idx]?.date || "");
              },
              label: (ctxItem) =>
                ctxItem.dataset.yAxisID === "y"
                  ? ` Doanh thu: ${money(ctxItem.parsed.y)}`
                  : ` Khung giờ: ${ctxItem.parsed.y}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: { family: "Be Vietnam Pro", size: 12, weight: "500" },
              color: "#475569",
            },
          },
          y: {
            position: "left",
            beginAtZero: true,
            border: { display: false },
            grid: { color: "#eef2f6" },
            ticks: {
              font: { family: "Be Vietnam Pro", size: 11 },
              color: "#64748b",
              callback: (v) => formatCompactMoney(v),
            },
          },
          y1: {
            position: "right",
            beginAtZero: true,
            suggestedMax: 3,
            border: { display: false },
            grid: { drawOnChartArea: false },
            ticks: {
              stepSize: 1,
              precision: 0,
              font: { family: "Be Vietnam Pro", size: 11, weight: "600" },
              color: "#ea580c",
            },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [dailySeries]);

  useEffect(() => {
    if (!courtRef.current || !topCourts.length) return;
    const ctx = courtRef.current.getContext("2d");
    const boxWidth = courtRef.current.parentElement?.clientWidth || 500;
    const isNarrow = boxWidth < 420;

    const barValueLabelsPlugin = {
      id: "barValueLabels",
      afterDatasetsDraw(chart) {
        const { ctx: c } = chart;
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length) return;
        c.save();
        c.font = `600 ${isNarrow ? 11 : 12}px 'Be Vietnam Pro', sans-serif`;
        c.fillStyle = "#0f172a";
        c.textAlign = "left";
        c.textBaseline = "middle";
        meta.data.forEach((bar, idx) => {
          const val = Number(chart.data.datasets[0].data[idx] || 0);
          c.fillText(formatCompactMoney(val), bar.x + 8, bar.y);
        });
        c.restore();
      },
    };

    const chart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: topCourts.map((c) => wrapCourtLabel(c.name, isNarrow ? 13 : 17)),
        datasets: [
          {
            label: "Doanh thu (đ)",
            data: topCourts.map((c) => Number(c.revenue || 0)),
            backgroundColor: topCourts.map(
              (_, idx) => COURT_BAR_COLORS[idx % COURT_BAR_COLORS.length],
            ),
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: { left: isNarrow ? 4 : 8, right: isNarrow ? 44 : 56, top: 8, bottom: 4 },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0f172a",
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              title: (items) => topCourts[items[0]?.dataIndex ?? 0]?.name || "",
              label: (ctxItem) => {
                const item = topCourts[ctxItem.dataIndex];
                return ` ${money(item.revenue)} (${item.bookings} khung)`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grace: "18%",
            border: { display: false },
            grid: { color: "#eef2f6" },
            ticks: {
              font: { family: "Be Vietnam Pro", size: isNarrow ? 10 : 11 },
              color: "#64748b",
              callback: (v) => formatCompactMoney(v),
            },
          },
          y: {
            border: { display: false },
            grid: { display: false },
            afterFit(axis) {
              if (isNarrow && axis.width < 112) axis.width = 112;
            },
            ticks: {
              autoSkip: false,
              padding: isNarrow ? 6 : 10,
              font: { family: "Be Vietnam Pro", size: isNarrow ? 11 : 12, weight: "600" },
              color: "#1e293b",
            },
          },
        },
      },
      plugins: [barValueLabelsPlugin],
    });
    return () => chart.destroy();
  }, [courtBreakdown]);

  useEffect(() => {
    if (!sportRef.current || !sportBreakdown.length) return;
    const ctx = sportRef.current.getContext("2d");

    const doughnutCenterPlugin = {
      id: "doughnutCenter",
      afterDraw(chart) {
        const arc = chart.getDatasetMeta(0)?.data?.[0];
        if (!arc) return;
        const { ctx: c } = chart;
        c.save();
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "500 11px 'Be Vietnam Pro', sans-serif";
        c.fillStyle = "#64748b";
        c.fillText("Tổng doanh thu", arc.x, arc.y - 11);
        c.font = "700 18px 'Be Vietnam Pro', sans-serif";
        c.fillStyle = "#0f172a";
        c.fillText(formatCompactMoney(totalSportRevenue), arc.x, arc.y + 11);
        c.restore();
      },
    };

    const chart = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: sportBreakdown.map((s) => s.sport),
        datasets: [
          {
            data: sportBreakdown.map((s) => Number(s.revenue || 0)),
            backgroundColor: sportBreakdown.map((s, idx) =>
              getSportColor(s.sport, idx),
            ),
            borderWidth: 3,
            borderColor: "#ffffff",
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0f172a",
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              label: (ctxItem) => {
                const item = sportBreakdown[ctxItem.dataIndex];
                const pct = totalSportRevenue
                  ? Math.round((Number(item.revenue || 0) / totalSportRevenue) * 100)
                  : 0;
                return ` ${item.sport}: ${money(item.revenue)} (${pct}% · ${item.bookings} khung)`;
              },
            },
          },
        },
      },
      plugins: [doughnutCenterPlugin],
    });
    return () => chart.destroy();
  }, [sportBreakdown, totalSportRevenue]);

  if (!dailySeries.length && !courtBreakdown.length && !sportBreakdown.length) {
    if (!showEmpty) return null;
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <TrendingUp size={24} />
        </span>
        <h2>Chưa có dữ liệu doanh thu</h2>
        <p>Khi có đơn đặt sân phù hợp bộ lọc, biểu đồ phân tích sẽ tự động hiển thị tại đây.</p>
      </div>
    );
  }

  const courtBoxHeight = Math.max(260, topCourts.length * 52 + 64);

  return (
    <div className="revenue-charts-stack">
      {paddedDaily.length > 0 && (
        <section className="panel chart-card">
          <div className="chart-head">
            <div>
              <h2>Doanh thu &amp; lượt đặt theo ngày</h2>
              <p>Theo dõi biến động doanh thu và số khung giờ đã đặt (tối thiểu 7 ngày gần nhất).</p>
            </div>
          </div>
          <div className="canvas-daily-box">
            <canvas ref={dailyRef} />
          </div>
        </section>
      )}

      {(topCourts.length > 0 || sportBreakdown.length > 0) && (
        <div className="revenue-charts-row-2">
          {topCourts.length > 0 && (
            <section className="panel chart-card">
              <div className="chart-head">
                <div>
                  <h2>Top sân doanh thu cao</h2>
                  <p>So sánh doanh thu giữa các địa điểm dẫn đầu.</p>
                </div>
              </div>
              <div className="canvas-court-box" style={{ height: `${courtBoxHeight}px` }}>
                <canvas ref={courtRef} />
              </div>
            </section>
          )}

          {sportBreakdown.length > 0 && (
            <section className="panel chart-card">
              <div className="chart-head">
                <div>
                  <h2>Tỷ trọng theo môn thể thao</h2>
                  <p>Phân bổ doanh thu theo từng bộ môn đang hoạt động.</p>
                </div>
              </div>
              <div className="canvas-sport-wrap">
                <canvas ref={sportRef} />
              </div>
              <div className="sport-legend-list">
                {sportBreakdown.map((item, idx) => {
                  const pct = totalSportRevenue
                    ? Math.round((Number(item.revenue || 0) / totalSportRevenue) * 100)
                    : 0;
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
                      <div className="sport-legend-val">
                        <strong>{money(item.revenue)}</strong>
                        <small>{item.bookings} khung</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
