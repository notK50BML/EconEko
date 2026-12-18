/* ==========================================================================
   EconEko — Charts (Chart.js via CDN)
   ========================================================================== */

const EconEkoCharts = (() => {
  let instances = [];

  const destroyAll = () => {
    instances.forEach((inst) => { try { inst.destroy(); } catch (e) {} });
    instances = [];
  };

  const getCtx = (id) => {
    const el = document.getElementById(id);
    return el ? el.getContext("2d") : null;
  };

  const commonOpts = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(15, 23, 42, 0.9)",
        padding: 8,
        cornerRadius: 6,
        titleFont: { weight: 700, size: 12 },
        bodyFont: { size: 12 },
        displayColors: false,
        callbacks: {
          label: (ctx) => ctx.parsed.y !== undefined ? ctx.parsed.y : ""
        }
      }
    },
    elements: { point: { radius: 0 } }
  };

  const renderLine = ({ id, labels, data, color = "#0e7490", label = "" }) => {
    const ctx = getCtx(id);
    if (!ctx) return null;
    const inst = new Chart(ctx, {
      type: "line",
      data: { labels, datasets: [{ label, data, borderColor: color, backgroundColor: color + "22", borderWidth: 2.5, fill: true, tension: 0.35, pointRadius: 0 }] },
      options: {
        ...commonOpts,
        scales: {
          x: { grid: { display: false, color: "#e2e8f0" }, ticks: { color: "#64748b", font: { size: 11 } } },
          y: { grid: { color: "#f1f5f9" }, ticks: { color: "#64748b", font: { size: 11 } }, beginAtZero: false }
        }
      }
    });
    instances.push(inst);
    return inst;
  };

  const renderBar = ({ id, labels, data, color = "#0e7490", label = "" }) => {
    const ctx = getCtx(id);
    if (!ctx) return null;
    const inst = new Chart(ctx, {
      type: "bar",
      data: { labels, datasets: [{ label, data, backgroundColor: color, borderRadius: 6, barPercentage: 0.7, categoryPercentage: 0.8 }] },
      options: {
        ...commonOpts,
        scales: {
          x: { grid: { display: false }, ticks: { color: "#64748b", font: { size: 11 } } },
          y: { grid: { color: "#f1f5f9" }, ticks: { color: "#64748b", font: { size: 11 } }, beginAtZero: true }
        }
      }
    });
    instances.push(inst);
    return inst;
  };

  const renderAuto = ({ id, labels, data, color, label, type = "auto" }) => {
    const chosen = type === "auto" ? (data.length <= 12 ? "bar" : "line") : type;
    return chosen === "bar"
      ? renderBar({ id, labels, data, color, label })
      : renderLine({ id, labels, data, color, label });
  };

  const renderSparkline = (canvas, data, color = "#0e7490") => {
    const ctx = canvas.getContext("2d");
    const width = canvas.width || 300;
    const height = canvas.height || 30;
    ctx.clearRect(0, 0, width, height);
    if (!data || data.length < 2) return;

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const pad = 4;
    const h = height - pad * 2;
    const step = width / (data.length - 1);

    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    data.forEach((v, i) => {
      const x = i * step;
      const y = pad + h - ((v - min) / range) * h;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // dot at latest point
    const lastX = width - step;
    const lastY = pad + h - ((data[data.length - 1] - min) / range) * h;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  return { renderLine, renderBar, renderAuto, renderSparkline, destroyAll };
})();

window.EconEkoCharts = EconEkoCharts;
