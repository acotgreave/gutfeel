// Settings you change in one place. Empty strings switch a feature off.
export const CONFIG = {
  // Where finished results are sent and percentiles come from (the Cloudflare Worker in /worker).
  // Leave empty until the worker is deployed: the game works without it and hides "better than X%".
  apiBase: 'https://gutfeel-api.howtospeakdata.workers.dev',

  // Analytics: 'plausible' (load their script in index.html), or '' to keep events in the console only.
  analytics: '',

  // Tip jar link (Ko-fi, Stripe Payment Link, Buy Me a Coffee...). Empty shows "coming soon".
  tipUrl: 'https://buy.stripe.com/4gMeVd79V2JfaaG0HFgIo00',

  // Contact address for feedback. Shown as text as well as a link.
  contactEmail: 'andy@howtospeakdata.com',

  // The science page on HowToSpeakData.com, unlocked as a reward.
  scienceUrl: 'https://howtospeakdata.com/gutfeel/',

  // The charts explainer and books page, linked from the footer on results and every other page.
  chartsUrl: 'https://howtospeakdata.com/gutfeel/',

  // Days played before the "How's it going?" feedback prompt shows on the results screen (once).
  feedbackAfterDays: 3,

  // Days played before the science reward pops up.
  scienceAfterDays: 4,

  // Testing: open every puzzle in the archive, including future ones. Set to false before launch.
  previewAll: false,

  // Shown at the foot of the Support page. Bump it with every push to main.
  version: '1.6 (30 Nov 2026)',

  // Share text
  siteName: 'gutfeel',
  siteUrl: 'gutfeel.howtospeakdata.com',
};
