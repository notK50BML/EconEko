/* ==========================================================================
   EconEko — public configuration
   This file is safe to commit: it contains no API keys or secrets.
   Secrets live in GitHub Actions (see README.md).
   ========================================================================== */

window.EconEkoConfig = {
  // Generated every 6 hours by .github/workflows/update-data.yml
  dataUrl: "data/live.json",

  // Re-check live.json every 6 hours while a tab is open (ms).
  refreshInterval: 6 * 60 * 60 * 1000,

  // MailerLite embedded form endpoints, one per frequency.
  // Create four forms in MailerLite (each adding subscribers to its own group)
  // and paste their action URLs here. Example:
  //   daily: "https://assets.mailerlite.com/jsonp/123456/forms/789012/subscribe"
  emailForms: {
    daily: "",
    weekly: "",
    monthly: "",
    release: ""
  },

  // Optional fallback used when a frequency-specific form is not configured.
  emailFormAction: "",

  // Public site URL, used in emails and links.
  siteUrl: ""
};
