/** Focused search snippets and public instructions for games with early search impressions. */
export const GAME_SEARCH_COPY: Readonly<Record<string, {title:string; description:string; how:string; online:string}>> = {
  undercover: {
    title: "Undercover Game Online – Play With Friends",
    description: "Play Undercover online with friends or share one phone. Give clues, spot the player with a different secret word and vote them out. For 4+ players.",
    how: "Undercover is a word-deduction party game for four or more players. Everyone gets a secret word; one player gets a similar but different word. Give one clue each without saying your secret word, discuss the clues and vote.",
    online: "Choose Play online with friends, sign in, create a room and share its code with the other players. Each player uses their own phone. If you are together, you can also add names and pass one device.",
  },
  "truth-or-dare": {
    title: "Truth or Dare Online Game – Free Party Cards",
    description: "Play Truth or Dare with friends online or on one phone. Pick a truth or dare card, take turns and skip any prompt you don't feel comfortable with.",
    how: "Choose the type of cards you want, take turns drawing a truth or dare and let each person choose whether to answer or skip. The aim is a fun conversation, not embarrassing anyone.",
    online: "Play together on a shared device or use Play online with friends to create a room after signing in. Friends can join with the room code from their own phones.",
  },
  "secret-santa": {
    title: "Secret Santa Online – Free Gift Name Draw",
    description: "Organise a Secret Santa gift draw with 3–30 players on one phone, or create an online room and invite friends to reveal their assigned name privately.",
    how: "Enter the names of your gift group, agree on a budget and set a gift theme if you want one. The shared-device draw assigns a different person to each player. Keep your match secret until gift day.",
    online: "Use the online Secret Santa option to create a room and invite your group. Each participant can reveal their own match on their device rather than passing your phone around.",
  },
  "house-party": {
    title: "House Party Games Online – Play With Friends",
    description: "Play House Party cards with friends: conversation starters, funny stories and light dares. Share one device or create an online room.",
    how: "Pick a mix of prompts for your group, take turns reading a card and share a story or try a light challenge. These cards work for birthdays, house parties or a casual evening with friends.",
    online: "Start an online room using Play online with friends, sign in and send the room code to the group. Or play face to face on one phone and let everyone skip any prompt.",
  },
};
