/* EconEko — FedSpeak scorecard and official document explorer */
const EconEkoFedSpeak = (() => {
  let payload = null;
  let historyChart = null;
  let visibleCount = 24;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const icon = (name, className = "icon-svg") => EconEkoIcons.svg(name, className);
  const score = (value) => value == null ? "—" : `${value > 0 ? "+" : ""}${Number(value).toFixed(2)}`;
  const stance = (value) => value >= 0.25 ? "hawk" : value <= -0.25 ? "dove" : "balanced";
  const date = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC"
  });
  const safeUrl = (value) => {
    try { return new URL(value).protocol === "https:" ? value : ""; } catch { return ""; }
  };
  const link = (url, text) => safeUrl(url)
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)} ${icon("external", "icon-inline")}</a>`
    : escapeHtml(text);

  const marker = (value) => value == null ? 50 : Math.max(0, Math.min(100, ((value + 3) / 6) * 100));

  const sparkline = (history) => {
    if (!history?.length) return '<span class="muted">No history</span>';
    const points = history.map((item, index) => {
      const x = history.length === 1 ? 50 : (index / (history.length - 1)) * 100;
      const y = 22 - ((item.score + 3) / 6) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return `<svg class="sparkline" viewBox="0 0 100 24" role="img" aria-label="Recent score history">
      <line x1="0" y1="12" x2="100" y2="12" class="spark-baseline"></line>
      <polyline points="${points}" class="spark-line"></polyline>
    </svg>`;
  };

  const buildMemberTimeline = (memberId) => {
    const rated = payload.documents
      .filter((document) => document.relevant && (memberId === "fomc" || document.memberId === memberId))
      .sort((a, b) => a.date.localeCompare(b.date));
    const timeline = [];
    const first = rated.length ? new Date(`${rated[0].date}T12:00:00Z`) : null;
    const last = rated.length ? new Date(`${rated[rated.length - 1].date}T12:00:00Z`) : null;
    if (!first) return timeline;
    first.setUTCDate(first.getUTCDate() + ((5 - first.getUTCDay() + 7) % 7));

    for (let time = first.getTime(); time <= last.getTime(); time += 7 * 86400000) {
      const prior = rated.filter((document) => {
        const timestamp = new Date(`${document.date}T12:00:00Z`).getTime();
        return timestamp <= time && time - timestamp <= 120 * 86400000;
      });
      if (!prior.length) continue;
      let total = 0;
      let weights = 0;
      for (const document of prior) {
        const age = (time - new Date(`${document.date}T12:00:00Z`).getTime()) / 86400000;
        const weight = Math.exp(-age / 60);
        total += document.score * weight;
        weights += weight;
      }
      timeline.push({
        date: new Date(time).toISOString().slice(0, 10),
        score: Number((total / weights).toFixed(2)),
        documents: prior.length
      });
    }
    return timeline;
  };

  const renderAnatomy = () => {
    const documents = payload.documents.filter((document) => document.relevant).slice(0, 12);
    const composite = payload.committee.score;
    document.getElementById("fedspeak-anatomy-body").innerHTML = `
      <p class="anatomy-formula">Composite = Σ(document score × recency weight) ÷ Σ(recency weights), where weight = e<sup>−age in days / 60</sup>. The gold line marks the current composite of <strong>${score(composite)}</strong>.</p>
      <div class="anatomy-chart" aria-label="Documents contributing to the current score">
        ${documents.map((document) => {
          const width = Math.min(50, (Math.abs(document.score) / 3) * 50);
          const left = document.score >= 0 ? 50 : 50 - width;
          return `<div class="anatomy-row">
            <span class="anatomy-label">${date(document.date)} · ${escapeHtml(document.speaker.replace("Federal Open Market Committee", "FOMC"))}</span>
            <div class="anatomy-track">
              <span class="anatomy-zero"></span>
              <span class="anatomy-composite-line" style="left:${marker(composite)}%" title="Committee composite"></span>
              <span class="anatomy-fill ${document.score >= 0 ? "hawk" : "dove"}" style="left:${left}%;width:${width}%"></span>
            </div>
            <strong class="${document.score >= 0 ? "hawk" : "dove"}">${score(document.score)}</strong>
          </div>`;
        }).join("")}
      </div>`;
  };

  const renderHistory = () => {
    if (!window.Chart) return;
    const memberId = document.getElementById("fedspeak-member-chart").value;
    const years = document.getElementById("fedspeak-range").value;
    let timeline = memberId === "fomc" ? payload.committee.timeline : buildMemberTimeline(memberId);
    if (years !== "all" && timeline.length) {
      const latest = new Date(`${timeline[timeline.length - 1].date}T12:00:00Z`).getTime();
      const cutoff = latest - Number(years) * 365.25 * 86400000;
      timeline = timeline.filter((point) => new Date(`${point.date}T12:00:00Z`).getTime() >= cutoff);
    }

    const styles = getComputedStyle(document.documentElement);
    const textColor = styles.getPropertyValue("--text-secondary").trim();
    const gridColor = styles.getPropertyValue("--border").trim();
    if (historyChart) historyChart.destroy();

    historyChart = new Chart(document.getElementById("fedspeak-timeline"), {
      type: "line",
      data: {
        labels: timeline.map((point) => point.date),
        datasets: [{
          label: "Hawk/dove score",
          data: timeline.map((point) => point.score),
          documentCounts: timeline.map((point) => point.documents),
          borderColor: "#155e75",
          backgroundColor: "rgba(21, 94, 117, 0.10)",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          fill: true,
          tension: 0.22
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => items[0]?.label || "",
              label: (context) => `Score ${score(context.parsed.y)} · ${context.dataset.documentCounts[context.dataIndex]} documents`
            }
          }
        },
        scales: {
          x: { ticks: { color: textColor, maxTicksLimit: 8 }, grid: { display: false } },
          y: {
            min: -3,
            max: 3,
            ticks: { color: textColor, stepSize: 1, callback: (value) => `${value > 0 ? "+" : ""}${value}` },
            grid: { color: (context) => context.tick.value === 0 ? gridColor : "transparent", lineWidth: 1.2 }
          }
        }
      }
    });
  };

  const setupHistoryControls = () => {
    const select = document.getElementById("fedspeak-member-chart");
    select.innerHTML = '<option value="fomc">Full committee</option>' + payload.members
      .map((member) => `<option value="${member.id}">${escapeHtml(member.name)}</option>`).join("");
    document.getElementById("fedspeak-range").addEventListener("change", renderHistory);
    select.addEventListener("change", renderHistory);
    window.addEventListener("econeko:display", renderHistory);
    document.getElementById("fedspeak-anatomy").addEventListener("toggle", renderAnatomy);
  };

  const renderOverview = () => {
    const committee = payload.committee;
    const rated = payload.documents.filter((document) => document.relevant);
    const covered = payload.members.filter((member) => member.documentCount > 0).length;
    document.getElementById("fedspeak-overview").innerHTML = `
      <article class="committee-card">
        <div class="committee-copy">
          <span class="section-kicker">Current communication composite</span>
          <h2>${escapeHtml(committee.label)}</h2>
          <p>${committee.documentsConsidered} recent rated documents, weighted by recency. ${committee.change == null ? "No earlier comparison is available." : `Change versus the preceding document set: <strong>${score(committee.change)}</strong>.`}</p>
          <div class="committee-meta"><span>${rated.length} rated documents</span><span>${covered} of ${payload.members.length} members covered</span><span>Updated ${date(payload.generatedAt.slice(0, 10))}</span></div>
        </div>
        <div class="committee-score"><span>${score(committee.score)}</span><small>−3 dove / +3 hawk</small></div>
        <div class="stance-spectrum" aria-label="Committee score ${score(committee.score)}">
          <div class="spectrum-labels"><span>Dovish</span><span>Balanced</span><span>Hawkish</span></div>
          <div class="spectrum-track"><span class="spectrum-midpoint"></span><span class="spectrum-marker" style="left:${marker(committee.score)}%"></span></div>
        </div>
      </article>`;
  };

  const renderMembers = () => {
    document.getElementById("fedspeak-members").innerHTML = `
      <div class="scorecard-wrap">
        <table class="scorecard-table">
          <thead><tr><th>Member</th><th>Recent stance</th><th>Relative</th><th>History</th><th>Latest rated communication</th></tr></thead>
          <tbody>${payload.members.map((member) => `
            <tr>
              <td><div class="member-identity">
                <img class="member-photo" src="${escapeHtml(member.imageUrl)}" alt="${member.boardProfile ? `Portrait of ${escapeHtml(member.name)}` : "Federal Reserve marker"}" loading="lazy">
                <div><strong>${escapeHtml(member.name)}</strong><span>${escapeHtml(member.role)} · ${escapeHtml(member.bank)}</span></div>
              </div></td>
              <td>${member.averageScore == null ? '<span class="no-evidence">No recent rated communication</span>' : `
                <div class="member-score ${stance(member.averageScore)}"><strong>${score(member.averageScore)}</strong><span>${escapeHtml(member.label)}</span></div>`}</td>
              <td>${member.relativeScore == null ? "—" : `<span class="relative-score">${score(member.relativeScore)}</span>`}</td>
              <td>${sparkline(member.history)}</td>
              <td>${member.latest ? `<div class="latest-document">${link(member.latest.url, member.latest.title)}<span>${date(member.latest.date)} · ${score(member.latest.score)}</span></div>` : "—"}</td>
            </tr>`).join("")}</tbody>
        </table>
      </div>`;

    document.querySelectorAll(".member-photo").forEach((image) => {
      image.addEventListener("error", () => { image.src = "assets/fed-mark.svg"; }, { once: true });
    });
  };

  const renderFilters = () => {
    const select = document.getElementById("fedspeak-member");
    const speakers = [...new Set(payload.documents.map((document) => document.speaker))].sort();
    select.innerHTML = '<option value="">All speakers</option>' + speakers
      .map((speaker) => `<option value="${escapeHtml(speaker)}">${escapeHtml(speaker)}</option>`).join("");
    const resetAndRender = () => {
      visibleCount = 24;
      renderDocuments();
    };
    for (const id of ["fedspeak-search", "fedspeak-member", "fedspeak-type", "fedspeak-stance"]) {
      document.getElementById(id).addEventListener("input", resetAndRender);
      document.getElementById(id).addEventListener("change", resetAndRender);
    }
    document.getElementById("fedspeak-more").addEventListener("click", () => {
      visibleCount += 24;
      renderDocuments();
    });
  };

  const renderDocuments = () => {
    const query = document.getElementById("fedspeak-search").value.trim().toLowerCase();
    const member = document.getElementById("fedspeak-member").value;
    const type = document.getElementById("fedspeak-type").value;
    const stanceFilter = document.getElementById("fedspeak-stance").value;

    const documents = payload.documents.filter((document) => {
      if (member && document.speaker !== member) return false;
      if (type && document.type !== type) return false;
      if (stanceFilter === "unscored" && document.relevant) return false;
      if (stanceFilter && stanceFilter !== "unscored" && stance(document.score) !== stanceFilter) return false;
      if (query) {
        const haystack = `${document.title} ${document.speaker} ${document.venue} ${document.rationale} ${(document.evidence || []).map((item) => item.excerpt).join(" ")}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    const visible = documents.slice(0, visibleCount);
    document.getElementById("fedspeak-result-count").textContent = `Showing ${visible.length} of ${documents.length} matching documents (${payload.documents.length} total)`;
    const more = document.getElementById("fedspeak-more");
    more.hidden = visible.length >= documents.length;
    more.textContent = `Show ${Math.min(24, documents.length - visible.length)} more documents`;
    document.getElementById("fedspeak-documents").innerHTML = visible.length ? visible.map((document) => `
      <article class="document-card">
        <div class="document-main">
          <div class="document-meta"><span class="document-type">${escapeHtml(document.type)}</span><time>${date(document.date)}</time></div>
          <h3>${link(document.url, document.title)}</h3>
          <p class="document-speaker">${escapeHtml(document.speaker)}</p>
          ${document.venue ? `<p class="document-venue">${escapeHtml(document.venue)}</p>` : ""}
          ${document.relevant ? `
            <p class="document-rationale">${escapeHtml(document.rationale)}</p>
            ${document.evidence?.length ? `<details class="document-evidence"><summary>Supporting text</summary>
              ${document.evidence.map((item) => `<blockquote><span>${item.weight > 0 ? "Hawkish" : "Dovish"} phrase: “${escapeHtml(item.phrase)}” (${item.weight > 0 ? "+" : ""}${item.weight})</span>${escapeHtml(item.excerpt)}</blockquote>`).join("")}
            </details>` : ""}` : '<span class="no-evidence">Not policy-scored: insufficient macro-policy content.</span>'}
        </div>
        ${document.relevant ? `<div class="document-score ${stance(document.score)}"><strong>${score(document.score)}</strong><span>${escapeHtml(document.label)}</span></div>` : ""}
      </article>`).join("") : '<div class="empty-state">No documents match these filters.</div>';
  };

  const renderMethod = () => {
    document.getElementById("fedspeak-method").innerHTML = `
      <div class="method-grid">
        <div><h3>Scale</h3><p>${escapeHtml(payload.rubric.scale)}. Balanced is not assigned when evidence is missing; those cases are explicitly labelled.</p></div>
        <div><h3>Calculation</h3><p>${escapeHtml(payload.rubric.method)}</p></div>
        <div><h3>Coverage</h3><p>${escapeHtml(payload.sourceCoverage)}</p></div>
        <div><h3>Interpretation</h3><p>${escapeHtml(payload.rubric.limitation)} Relative scores are arithmetic differences from the committee composite.</p></div>
      </div>`;
  };

  const setupExport = () => {
    document.getElementById("fedspeak-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const linkElement = document.createElement("a");
      linkElement.href = url;
      linkElement.download = "econeko-fedspeak.json";
      document.body.appendChild(linkElement);
      linkElement.click();
      linkElement.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  const load = async () => {
    try {
      const response = await fetch(`data/fedspeak.json?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      payload = await response.json();
      setupHistoryControls();
      renderOverview();
      renderHistory();
      renderAnatomy();
      renderMembers();
      renderFilters();
      renderDocuments();
      renderMethod();
      setupExport();
    } catch (error) {
      document.getElementById("fedspeak-overview").innerHTML = `<div class="alert alert-warn">FedSpeak data is unavailable. Run <code>node scripts/fedspeak.mjs</code> to build it.</div>`;
      console.info("[FedSpeak]", error.message);
    }
  };

  return { load };
})();

window.EconEkoFedSpeak = EconEkoFedSpeak;
EconEkoFedSpeak.load();
