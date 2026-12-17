/* ==========================================================================
   EconEko — email signup
   Posts to MailerLite's embedded-form endpoint (one form per frequency, each
   adding subscribers to its own group). Falls back to a clearly-labelled
   demo mode that stores signups in this browser only.
   ========================================================================== */

const EconEkoEmail = (() => {
  const CONFIG = {
    forms: (window.EconEkoConfig && window.EconEkoConfig.emailForms) || {},
    fallbackAction: (window.EconEkoConfig && window.EconEkoConfig.emailFormAction) || "",
    siteUrl: (window.EconEkoConfig && window.EconEkoConfig.siteUrl) || ""
  };

  const DEMO_KEY = "econeko_demo_subscribers";

  const actionFor = (frequency) =>
    CONFIG.forms[frequency] || CONFIG.forms.weekly || CONFIG.fallbackAction || "";

  const getDemoSubscribers = () => {
    try {
      return JSON.parse(localStorage.getItem(DEMO_KEY) || "[]");
    } catch {
      return [];
    }
  };

  const saveDemoSubscriber = (entry) => {
    try {
      const list = getDemoSubscribers();
      if (list.some((item) => item.email === entry.email)) return false;
      list.push(entry);
      localStorage.setItem(DEMO_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  };

  /**
   * Submit to MailerLite's JSONP form endpoint through a hidden iframe.
   * This avoids CORS and does not navigate away from the page.
   */
  const submitToForm = (action, fields) =>
    new Promise((resolve) => {
      const frameName = `econeko-mailerlite-${Date.now()}`;
      const iframe = document.createElement("iframe");
      iframe.name = frameName;
      iframe.style.display = "none";
      iframe.setAttribute("aria-hidden", "true");
      document.body.appendChild(iframe);

      const form = document.createElement("form");
      form.method = "POST";
      form.action = action;
      form.target = frameName;
      form.style.display = "none";

      for (const [name, value] of Object.entries(fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.appendChild(input);
      }

      document.body.appendChild(form);

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
        setTimeout(() => {
          form.remove();
          iframe.remove();
        }, 1200);
      };

      iframe.addEventListener("load", finish);
      form.submit();
      setTimeout(finish, 2000);
    });

  const subscribe = async ({ email, name, prefs }) => {
    const frequency = prefs.frequency || "weekly";
    const regions = (prefs.regions || []).join(",");
    const action = actionFor(frequency);

    if (action) {
      await submitToForm(action, {
        "fields[email]": email,
        "fields[name]": name || "",
        "fields[frequency]": frequency,
        "fields[regions]": regions,
        "ml-submit": "1",
        "anticsrf": "true"
      });

      return {
        ok: true,
        demo: false,
        message: "Thanks — you're on the list. Check your inbox for a confirmation or welcome email."
      };
    }

    const added = saveDemoSubscriber({
      email,
      name,
      prefs,
      subscribedAt: new Date().toISOString()
    });

    return {
      ok: true,
      demo: true,
      message: added
        ? "Demo mode: saved in this browser only. Connect MailerLite in config.js to send real emails."
        : "You're already in this browser's demo list."
    };
  };

  const renderSignup = (containerId) => {
    const el = document.getElementById(containerId);
    if (!el) return;

    const live =
      Object.values(CONFIG.forms).some(Boolean) || !!CONFIG.fallbackAction;

    el.innerHTML = `
      <div class="email-signup-card">
        <div class="email-signup-head">
          <span class="email-signup-icon">${EconEkoIcons.svg("mail")}</span>
          <h3>Get economic updates by email</h3>
        </div>
        <p class="email-signup-desc">Free summaries of Singapore and U.S. economic data, written from the latest official figures. Choose how often you want them.</p>
        <p class="email-signup-count" id="email-count"></p>
        <form class="email-signup-form" id="email-signup-form">
          <input type="text" id="email-name" placeholder="Your name" class="email-input" autocomplete="name" />
          <input type="email" id="email-address" placeholder="you@example.com" required class="email-input" autocomplete="email" />
          <div class="email-prefs">
            <label class="email-pref-label" for="email-frequency">Frequency:</label>
            <select id="email-frequency" class="email-select">
              <option value="daily">Daily</option>
              <option value="weekly" selected>Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="release">On new releases</option>
            </select>
          </div>
          <div class="email-prefs">
            <label class="email-pref-label">Regions:</label>
            <div class="email-checkboxes">
              <label><input type="checkbox" value="singapore" checked> Singapore</label>
              <label><input type="checkbox" value="us" checked> United States</label>
            </div>
          </div>
          <button type="submit" class="btn btn-primary" id="email-submit">Subscribe</button>
        </form>
        <div id="email-signup-msg" class="email-signup-msg"></div>
        <p class="email-signup-note">No spam. Data from METI, SingStat, FRED and data.gov.sg. Not financial advice.</p>
        ${live ? "" : `<p class="email-signup-note" style="color:var(--warning,#b45309);">Demo mode: email delivery is not connected yet. Add your MailerLite form URLs in <code>config.js</code>.</p>`}
      </div>
    `;

    const form = document.getElementById("email-signup-form");
    const msg = document.getElementById("email-signup-msg");
    const countEl = document.getElementById("email-count");

    const updateCount = () => {
      if (live) {
        countEl.textContent = "";
        return;
      }
      const n = getDemoSubscribers().length;
      countEl.textContent = n > 0 ? `${n} demo signup${n !== 1 ? "s" : ""} in this browser` : "";
      countEl.style.cssText = "font-size:0.85rem;color:var(--muted);margin:0 0 0.5rem;";
    };

    updateCount();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const email = document.getElementById("email-address").value.trim();
      const name = document.getElementById("email-name").value.trim();
      const frequency = document.getElementById("email-frequency").value;
      const regions = [...document.querySelectorAll(".email-checkboxes input:checked")].map(
        (checkbox) => checkbox.value
      );

      if (!email || !email.includes("@")) {
        msg.textContent = "Please enter a valid email address.";
        msg.className = "email-signup-msg error";
        return;
      }

      if (!regions.length) {
        msg.textContent = "Choose at least one region.";
        msg.className = "email-signup-msg error";
        return;
      }

      const button = document.getElementById("email-submit");
      button.disabled = true;
      button.textContent = "Subscribing…";

      try {
        const result = await subscribe({ email, name, prefs: { frequency, regions } });
        msg.textContent = result.message;
        msg.className = "email-signup-msg success";
        form.reset();
        updateCount();
      } catch (err) {
        msg.textContent = "Something went wrong. Please try again.";
        msg.className = "email-signup-msg error";
      } finally {
        button.disabled = false;
        button.textContent = "Subscribe";
      }
    });
  };

  const getSubscriberCount = () => getDemoSubscribers().length;

  return { subscribe, renderSignup, getSubscriberCount, CONFIG };
})();

window.EconEkoEmail = EconEkoEmail;
