import {
  Chart,
  RadarController,
  DoughnutController,
  RadialLinearScale,
  LineElement,
  PointElement,
  ArcElement,
  Filler,
  Tooltip,
} from "chart.js";
import type { scoreCattell } from "./cattell";

Chart.register(
  RadarController,
  DoughnutController,
  RadialLinearScale,
  LineElement,
  PointElement,
  ArcElement,
  Filler,
  Tooltip,
);
type Factor = ReturnType<typeof scoreCattell>[number];
const digits = new Intl.NumberFormat("fa-IR");
const bands = [
  { label: "تراز ۱ تا ۳", key: "low" },
  { label: "تراز ۴ تا ۷", key: "middle" },
  { label: "تراز ۸ تا ۱۰", key: "high" },
  { label: "بدون تراز قابل نمایش", key: "unknown" },
];
function bandIndex(factor: Factor) {
  if (factor.balance === null) return 3;
  if (factor.balance <= 3) return 0;
  return factor.balance <= 7 ? 1 : 2;
}

// A theme change can arrive from the system or another tab while the dialog is open.
document.addEventListener("themechange", () => {
  for (const id of ["profile-radar", "score-ring"]) Chart.getChart(id)?.update("none");
});

export function clearFactorCharts() {
  for (const id of ["profile-radar", "score-ring"])
    Chart.getChart(id)?.destroy();
  document.getElementById("factor-charts")!.hidden = true;
}

export function drawFactorCharts(scores: Factor[]) {
  // Validity is reported separately in the table; it is not a personality axis.
  const factors = scores.filter((f) => f.code !== "V");
  const values = factors.map((f) => (bandIndex(f) === 3 ? null : f.balance));
  const counts = [0, 0, 0, 0];
  for (const f of factors) counts[bandIndex(f)]++;
  const group = document.getElementById("factor-charts")!;
  group.hidden = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reduced ? 0 : 780;
  const palette = getComputedStyle(group);
  const color = (name: string) => palette.getPropertyValue("--" + name).trim();
  const font = { family: "Vazir, sans-serif", size: 12 };

  new Chart(document.querySelector<HTMLCanvasElement>("#profile-radar")!, {
    type: "radar",
    data: {
      labels: factors.map((f) => f.code),
      datasets: [
        {
          data: values,
          borderColor: () => color("band-middle"),
          borderWidth: 2,
          backgroundColor: () => color("plot-wash"),
          fill: counts[3] === 0,
          spanGaps: false,
          pointBackgroundColor: () => color("band-middle"),
          pointBorderColor: () => color("plot-label"),
          pointRadius: 3.5,
          pointHoverRadius: 6,
          pointHitRadius: 10,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration },
      scales: {
        r: {
          min: 1,
          max: 10,
          ticks: { stepSize: 3, display: false },
          angleLines: { color: () => color("plot-grid") },
          grid: { color: () => color("plot-grid") },
          pointLabels: {
            color: () => color("plot-label"),
            font: { size: 11, weight: 600 },
            padding: 4,
          },
        },
      },
      plugins: {
        tooltip: {
          rtl: true,
          titleFont: font,
          bodyFont: font,
          displayColors: false,
          callbacks: {
            title: (items) => factors[items[0].dataIndex].name,
            label: (item) =>
              "تراز " + digits.format(Number(item.raw)) + " از ۱۰",
          },
        },
      },
    },
  });
  new Chart(document.querySelector<HTMLCanvasElement>("#score-ring")!, {
    type: "doughnut",
    data: {
      labels: bands.map((b) => b.label),
      datasets: [
        {
          data: counts,
          backgroundColor: (item) => color("band-" + bands[item.dataIndex].key),
          borderWidth: 0,
          spacing: 3,
          borderRadius: 4,
          hoverOffset: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "78%",
      layout: { padding: 4 },
      animation: { duration },
      plugins: {
        tooltip: {
          rtl: true,
          bodyFont: font,
          titleFont: font,
          callbacks: {
            label: (item) => digits.format(Number(item.raw)) + " عامل",
          },
        },
      },
    },
  });
  document.getElementById("charted-count")!.textContent = digits.format(
    factors.length - counts[3],
  );
  const legend = document.getElementById("band-legend")!;
  legend.replaceChildren();
  bands.forEach((band, i) => {
    const item = document.createElement("li"),
      count = document.createElement("strong");
    item.dataset.band = band.key;
    count.textContent = digits.format(counts[i]);
    item.append(band.label, count);
    legend.append(item);
  });

  const bars = document.getElementById("score-bars")!;
  bars.replaceChildren();
  const ordered = factors
    .filter((f) => bandIndex(f) !== 3)
    .sort((a, b) => b.balance! - a.balance!);
  for (const [i, factor] of ordered.entries()) {
    const row = document.createElement("div"),
      name = document.createElement("span"),
      code = document.createElement("bdi"),
      track = document.createElement("div"),
      fill = document.createElement("i"),
      value = document.createElement("strong");
    row.className = "rank-row";
    code.textContent = factor.code;
    name.append(code, " " + factor.name);
    track.className = "rank-track";
    fill.style.width = factor.balance! * 10 + "%";
    row.dataset.band = bands[bandIndex(factor)].key;
    fill.style.animationDelay = Math.min(i * 32, 300) + "ms";
    track.append(fill);
    value.textContent = digits.format(factor.balance!);
    row.append(name, track, value);
    bars.append(row);
  }
  const note = document.getElementById("chart-exclusions")!;
  note.hidden = !counts[3];
  note.textContent =
    "عامل‌های بدون تراز در مقایسه رسم نمی‌شوند: " +
    factors
      .filter((f) => bandIndex(f) === 3)
      .map((f) => f.code)
      .join("، ");
}
