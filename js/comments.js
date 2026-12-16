// The one-line comment under the day's score: ten for each face level (the same cut-offs as mood() in score.js).
// The fourth line of each level is a running joke that gets further from home as the score drops.
export const COMMENTS = [
  { from: 90, lines: [
    'You pour pasta for two and get pasta for two.',
    'Somewhere, a tape measure just lost its job.',
    'Spirit levels check themselves against you.',
    'Right house. The kettle’s already on.',
    'You’re banned from guessing the sweets in the jar.',
    'Suspicious. Have you seen the answers?',
    'You find the right Tupperware lid first time, don’t you?',
    'You may cut the cake. Every cake. For ever.',
    'Go on, tell everyone it was just a guess.',
    'Your gut knew you’d get this score.',
  ] },
  { from: 75, lines: [
    'You could park a van in one go.',
    'Recipes are only suggestions to you.',
    'I’d let you hang my pictures.',
    'Right house, wrong doorbell.',
    'You’d get the sofa through the door.',
    'Your gut is wasted on digestion.',
    'I’d trust you to split the bill by eye.',
    'You may be a little bit smug. A little bit.',
    'I want you packing the car for my holiday.',
    'When you say five minutes, you mean six.',
  ] },
  { from: 60, lines: [
    'The shelf’s up. It’s only slightly wonky.',
    'Good enough for a stew. Not for a soufflé.',
    'You’d get into that parking space. Eventually.',
    'Right street, wrong house.',
    'You can pour the wine, but I’m watching.',
    'Solid. Like a builder saying “that’ll be fine”.',
    'You’d cut the cake fairly. Well, fairly fairly.',
    'Your gut did its homework on the bus.',
    'Only one extra trip to the paint shop.',
    'More reliable than my weather app.',
  ] },
  { from: 45, lines: [
    'You always cook too much rice, don’t you?',
    'The picture’s up. So are six spare holes.',
    'Your gut shrugged, and it shows.',
    'Right town, wrong street.',
    'That’s a very firm “ish”.',
    'You’d buy a rug that’s nearly the right size.',
    'Not good. Not bad. Very beige.',
    'Your gut was thinking about lunch.',
    'A coin toss would like a word.',
    'You’d bring nine chairs for twelve guests.',
  ] },
  { from: 30, lines: [
    'Please don’t cut your own fringe.',
    'Your curtains stop at the knee, don’t they?',
    'Step away from the flat-pack.',
    'Right country. Probably.',
    'Bold guesses. Wrong, but bold.',
    'Spaghetti for one, feeds nine.',
    'Your “back in ten minutes” worries me.',
    'That bollard didn’t come out of nowhere.',
    'Your gut would like to speak to a lawyer.',
    'Let someone else order the carpet.',
  ] },
  { from: 0, lines: [
    'I wouldn’t trust you with a measuring spoon.',
    'Were you holding the phone upside down?',
    'That was your gut? Get a second opinion.',
    'Wrong planet.',
    'Kindly put the salt down.',
    'You’d miss the floor if you fell over.',
    'Let somebody else carve the turkey.',
    'Darts would have been quicker, and closer.',
    'Your gut has left the building.',
    'Tomorrow can only be better. Surely.',
  ] },
];

export const linesFor = (score) => COMMENTS.find((c) => score >= c.from).lines;

// Picks a line for a score: one of those this player has seen least, so none repeats until all ten at that
// level have been seen, and never the latest one again. results: the player's saved results (date -> result);
// each keeps its own line in result.comment, so a day always shows the same one.
export function pickComment(score, results = {}, rand = Math.random) {
  const lines = linesFor(score);
  const seen = Object.values(results).filter((r) => lines.includes(r.comment)).sort((a, b) => (a.at || 0) - (b.at || 0)).map((r) => r.comment);
  const times = (l) => seen.filter((s) => s === l).length;
  const least = Math.min(...lines.map(times));
  const fresh = lines.filter((l) => times(l) === least);
  const choice = fresh.length > 1 ? fresh.filter((l) => l !== seen.at(-1)) : fresh;
  return choice[Math.floor(rand() * choice.length)];
}
