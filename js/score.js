// Scoring. Every answer scores 0-100 and earns 0-5 squares; the day's score is the average.

// Bars: judged on the ratio between guess and answer, so half and double are equally wrong.
// 100% if exact, 50% at double or half, 0% at four times out.
export function scoreBar(guess, answer) {
  const miss = Math.abs(Math.log2(Math.max(guess, answer / 1000) / answer));
  return Math.round(Math.max(0, 1 - miss / 2) * 100);
}

// Bars from 14 Dec 2026: judged on the gap you can see. Too long: 0% when the gap is twice the answer.
// Too short: 0% at an empty bar, so half and double still score 50%, and dragging a bar to nothing scores nothing.
export const BAR_GAP_FROM = '2026-12-14';
export function scoreBarGap(guess, answer) {
  const s = guess > answer ? 1 - (guess - answer) / (2 * answer) : guess / answer;
  return Math.round(Math.max(0, s) * 100);
}
// Which bar rule a puzzle uses: older days keep the ratio rule, so their saved scores still match.
export const barScorer = (date) => (date >= BAR_GAP_FROM ? scoreBarGap : scoreBar);

// Pies: judged on percentage points. 100% if exact, 90% at 2.5 points, 0% at 25 or more.
export function scorePie(guess, answer) {
  return Math.round(Math.max(0, 100 - 4 * Math.abs(guess - answer)));
}

// Slopes: judged on distance along the axis. 0% at a third of the axis range out.
export function scoreSlope(guess, answer, axisSpan) {
  const zeroAt = axisSpan / 3;
  return Math.round(Math.max(0, 1 - Math.abs(guess - answer) / zeroAt) * 100);
}

export function squares(score) {
  return score >= 90 ? 5 : score >= 75 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : score >= 20 ? 1 : 0;
}

export function dayScore(scores) {
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}
// The mood scale on results and in shares: star-struck down to angry, each face easy to tell apart when small.
// The mood scale on results and in shares: delirious joy down to misery.
export function mood(score) {
  return score >= 90 ? '🤩' : score >= 75 ? '😎' : score >= 60 ? '🙂' : score >= 45 ? '😐' : score >= 30 ? '😬' : '😡';
}

// Keycap numbers for the answer lines: 1️⃣ 2️⃣ 3️⃣ ...
export const keycap = (n) => `${n}️⃣`;
