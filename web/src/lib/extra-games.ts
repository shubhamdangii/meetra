export const EXTRA_GAMES = [
  { id: "housie", name: "Housie", line: "One live caller for phone and paper tickets.", players: "2–30 players", mode: "group" },
  { id: "spot-the-switch", name: "Spot the Switch", line: "Find the differences before the minute runs out.", players: "1 player", mode: "solo" },
  { id: "memory-match", name: "Memory Match", line: "Flip cards and find all eight pairs.", players: "1 player", mode: "solo" },
  { id: "word-scramble", name: "Word Scramble", line: "Unmix the letters to solve the clue.", players: "1 player", mode: "solo" },
  { id: "sketch-bot", name: "Humans vs Sketch Bot", line: "Take turns drawing and trying to fool the sketch matcher.", players: "4–5 players · one device", mode: "group" },
] as const;
export type ExtraGame = typeof EXTRA_GAMES[number];
