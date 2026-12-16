// Settings you change in one place. Empty strings switch a feature off.
export const CONFIG = {
  // Where finished results are sent and percentiles come from (the Cloudflare Worker in /worker).
  // Leave empty until the worker is deployed: the game works without it and hides "better than X%".
  apiBase: 'https://gutfeel-api.howtospeakdata.workers.dev',

  // Product events (puzzle opened, shared, returned...): 'own' sends them to the results service (apiBase),
  // 'plausible' to Plausible (load their script in index.html), '' keeps them in the console only.
  // Visits are counted by Cloudflare's own analytics on playgutfeel.com.
  analytics: 'own',

  // Set to the new address once it is live (e.g. 'https://playgutfeel.com/play/'): anyone opening the game
  // on the old address is then sent there. Empty = off.
  movedTo: 'https://playgutfeel.com/play/',

  // Early-player badges (js/badges.js), by the day someone first played: before founderBefore = Founding
  // player (before the beta opens), before betaBefore = Beta tester (before the public launch). '' = off.
  founderBefore: '2027-01-11',
  betaBefore: '2027-02-08',
  movedFrom: 'gutfeel.howtospeakdata.com',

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

  // Pre-release numbering: v0.N, where N goes up by one with every push to main (0.9, 0.10, 0.11...).
  // Shown as a badge by the logo on every page and on the Support page.
  version: '0.54',
  released: '16 Dec 2026',
  // While true: the "Pre-release" badge by the logo, and "(pre-release)" in shared results. Set false at launch.
  prerelease: true,

  // Share text
  siteName: 'gutfeel',
  // The link at the end of a shared result: straight to the game, not the sign-up page at / (from v0.54).
  // ?src=share lets plays that came from a share be counted.
  siteUrl: 'playgutfeel.com/play/?src=share',
};
