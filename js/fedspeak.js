/* EconEko — FedSpeak scorecard and official document explorer */
const EconEkoFedSpeak = (() => {
  let payload = null;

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
    for (const id of ["fedspeak-search", "fedspeak-member", "fedspeak-type", "fedspeak-stance"]) {
      document.getElementById(id).addEventListener("input", renderDocuments);
      document.getElementById(id).addEventListener("change", renderDocuments);
    }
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

    document.getElementById("fedspeak-result-count").textContent = `${documents.length} of ${payload.documents.length} documents`;
    document.getElementById("fedspeak-documents").innerHTML = documents.length ? documents.map((document) => `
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
      renderOverview();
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
