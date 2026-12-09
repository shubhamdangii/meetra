import { hash, typeSlug, type MeetEvent } from "./events";

type Prompts = readonly [string, string];

// Two original prompts per event format. Keep answers easy even for first-timers.
export const EVENT_ICEBREAKERS: Readonly<Record<string, Prompts>> = {
  "2AM Deep Talks": ["What small thing would you put in a museum of ordinary joys?", "What question would you print on the back of the moon?"],
  "Acoustic Jam": ["If your week were a three-chord song, what would you call it?", "Which everyday sound deserves a solo on stage?"],
  "Back-to-Back Draw": ["How would you describe a pineapple without naming its shape or colour?", "What would be an impossible animal to describe using only directions?"],
  "Bluff & Deal": ["Which snack would you trust least at a poker table?", "If a deck had a new card called The Liar, what would it look like?"],
  "Boards & Chai": ["If your chai could bend one board-game rule, which one would it break?", "Invent a board-game piece that causes chaos every time it moves. What is it?"],
  "Bollywood Charades": ["What fake Bollywood title would be impossible to act out?", "Which everyday chore deserves a dramatic Bollywood slow-motion scene?"],
  "Bonfire Jam": ["What sound would you add to the world's smallest bonfire band?", "What would you name a song written by a toasted marshmallow?"],
  "Book Swap": ["What warning label would you put on your favourite book?", "What stranger would you trust to pick your next book: a baker, a magician or a bus driver?"],
  "Books & Bites": ["What snack would you serve to a fictional character, and who gets it?", "If a sandwich came with a chapter title, what would yours say?"],
  "Bowling Bash": ["What would your bowling ball say if it could give a post-match interview?", "What celebration would you invent for knocking down exactly one pin?"],
  "Cake Painting": ["If your cake had to look like a weather forecast, what would you paint?", "What tiny disaster would look surprisingly good painted in frosting?"],
  "Candle Making": ["What would a candle called ‘I Cancelled My Plans’ smell like?", "If you could bottle one ordinary smell in a candle, what would it be?"],
  "Chai & Poetry": ["Give a cutting chai a dramatic one-line poem. What does it say?", "What two words should never rhyme, but you wish they did?"],
  "Chugli Club": ["What imaginary headline would make your group chat explode?", "What would the neighbourhood pigeons be gossiping about today?"],
  "City Scavenger Hunt": ["What ordinary street object would you hide a treasure clue inside?", "What would be the funniest item to put at the end of a city treasure hunt?"],
  "Coffee Rave": ["If a coffee order were a DJ name, what would yours be?", "Which sound from a café would make the best dance beat?"],
  "Cooking Club": ["If onions could leave a review of your cooking, what would they say?", "What ingredient would you give a dramatic entrance in a cooking show?"],
  "Craft & Chill": ["If you had only a paper cup and tape for an art show, what would you make?", "What household object deserves a handmade outfit?"],
  "Cycling Club": ["If your bike had a bell that played one sound, what would it play?", "What silly name would you give a cycling route with one very long hill?"],
  "Escape Room": ["What ordinary object would you trust least in an escape room?", "What would be the funniest password for a secret door?"],
  "Fake Shaadi": ["What song should play when the fictional baraat arrives on bicycles?", "What would you write on the invitation to the most ridiculous pretend shaadi?"],
  "Find Your Pair": ["What everyday object would be your unlikely sidekick, and why?", "If two snacks formed a team, which pair would win?"],
  "Go-Karting Night": ["What ridiculous sponsor would be on your go-kart?", "What harmless joke would you print on the back of your racing helmet?"],
  "GTA-Goat": ["What completely harmless side quest would you add to an open-world game?", "If a goat ran your fictional city, what would its first rule be?"],
  "Heritage Walk": ["If an old doorway could answer one question, what would you ask?", "What everyday object from today belongs in a city museum in 100 years?"],
  "Home Cinema": ["What movie scene would be improved by a completely unnecessary interval?", "If the popcorn got top billing in a movie, what would the film be called?"],
  "Hoop & Chill": ["What basketball move deserves a completely over-the-top name?", "What would your team mascot be if it had to fit in a backpack?"],
  "Hot Seat": ["What harmless opinion could you defend for exactly 30 seconds?", "What silly topic could you answer questions about all night?"],
  "Hot Takes Night": ["What low-stakes hill would you die on: snack, playlist or seating choice?", "What everyday object deserves an award everyone else would disagree with?"],
  "Human Bingo": ["What oddly specific skill would get you a square on a human bingo card?", "What bingo square would be funniest if the whole room could claim it?"],
  "Improv Comedy": ["What sentence would make the best opening line to a very weird scene?", "Name an unlikely object and an even less likely job for it. What are they?"],
  "Introverts' Dinner": ["What question would make you forget you were doing small talk?", "If silence had a flavour, what would you order at dinner?"],
  "Jenga Questions": ["What tiny joke would you write on a Jenga block for a stranger to find?", "What rule would you add to Jenga to make the losing move the most fun?"],
  "Karaoke Chaos": ["Which song would you perform as if you were reporting the news?", "What song would you sing to an audience of very judgemental cats?"],
  "Laser Tag": ["What ridiculous laser-tag codename would you choose?", "What harmless prop would make the best cover in a laser-tag arena?"],
  "Life & Lunch": ["If your next little life upgrade were on a lunch menu, what would it be?", "What everyday skill should come with an optional lunch break?"],
  "Listening Party": ["What track would you play to announce the end of an uneventful Tuesday?", "What song would you choose to soundtrack a kettle waiting to boil?"],
  "Mafia Night": ["What innocent excuse would somehow make you sound suspicious in Mafia?", "Which café item would make the least convincing mafia alibi?"],
  "Most Likely To": ["What delightfully low-stakes thing are you most likely to do?", "What ‘most likely to’ award would you give a pet hamster?"],
  "Movie Pitch": ["Pitch a movie in which the lift button is the villain. What is the title?", "What movie would you make if your entire budget bought only a kettle?"],
  "Murder Mystery": ["What harmless item would be your detective's most misleading clue?", "What would your fictional detective notice that everyone else missed?"],
  "Mystery Dinner": ["If the menu could give you one mysterious hint, what would it say?", "What would you call a mystery novel set entirely at a dinner table?"],
  "Open Mic": ["What would be the title of your 30-second open-mic debut?", "Which object in your room would give the funniest speech on stage?"],
  "Origami & Coffee": ["What impossible thing would you try to fold out of one sheet of paper?", "What paper creature would you appoint official café manager?"],
  "Photo Walk": ["What unnoticed detail would you turn into a photo series?", "If you could photograph a smell, what would be in the frame?"],
  "Pickleball & Dinner": ["Which dinner dish would make the best pickleball team name?", "If you named a pickleball shot after a food, what would the shot be called?"],
  "Potluck Picnic": ["What dish would you bring to a picnic on the moon?", "What dish would win a potluck judged entirely by five-year-olds?"],
  "Pottery & Chai": ["What would you make if a slightly crooked mug could have a superpower?", "What would you write on the bottom of a mug for the next person to discover?"],
  "PowerPoint Night": ["What ridiculous topic could you present with a completely straight face?", "What useless skill deserves a seven-slide pitch deck?"],
  "Quiz Night": ["What topic would you put in a quiz round called ‘Only I Know This’?", "What would you name a quiz team made up entirely of pigeons?"],
  "Rage Room": ["What mildly annoying everyday sound would you mute forever?", "What phrase would you retire from every group chat with a tiny ceremony?"],
  "Rock Climbing": ["What would you name a climbing route built for a very determined gecko?", "What message would you leave on a tiny note at the top of the wall?"],
  "Run & Coffee": ["What would your running shoes say in a post-run press conference?", "If your next run had a finish-line snack named after it, what would it be?"],
  "Salsa Social": ["What would you name a dance move you invented by accident?", "What song would make even a very serious statue want to dance?"],
  "Silent Reading": ["What sentence would you put on a bookmark someone could find years later?", "What book cover would persuade you to read a genre you usually skip?"],
  "Sip & Paint": ["If a drink had to be painted as a landscape, what would yours look like?", "What colour would you mix for a paint named ‘just one more sip’?"],
  "Sketch Walk": ["What would you draw if you had only ten seconds at a street corner?", "What ordinary street sign would you redesign if the city asked you?"],
  "Smash & Chai": ["What would you name a badminton move powered entirely by chai?", "If a shuttlecock could lodge a complaint, what would it be about?"],
  "Spyfall": ["What strangely specific detail would give away a spy in a chai stall?", "What location would be hardest to pretend you know in a game of Spyfall?"],
  "Stargazing Trip": ["If you found a constellation shaped like a snack, what would you call it?", "What question would you send to the stars on a paper plane?"],
  "Street Food Walk": ["Which two street snacks would make the weirdest delicious duo?", "If a street-food stall sold only one bite from your week, what would it be?"],
  "Sunday Breakfast Club": ["Who would win a Sunday breakfast debate: poha, paratha or dosa?", "What food would you bravely put on a breakfast menu at noon?"],
  "Sunrise Trek": ["What title would you give a sunrise if it were a movie?", "What tiny thing would make an early alarm totally worth it?"],
  "Supper Club": ["What would the first dish on a menu inspired by your hometown be?", "Which kitchen utensil would you appoint as the supper-club host?"],
  "Techies Unwind": ["What completely unnecessary app would you secretly download?", "What everyday problem deserves the most over-engineered solution?"],
  "Tote Painting": ["What two-word slogan would you paint on a tote for errands?", "What creature would you paint on the official emergency-snack tote?"],
  "Turf Showdown": ["What would your team chant be if you were only allowed three words?", "If the turf had a commentator for your warm-up, what would they say?"],
  "Two Truths, Lie": ["What could a potted plant claim as its most believable lie?", "What mundane truth would sound fake if you said it very dramatically?"],
  "Undercover": ["What word sounds so suspicious that it would make a bad code word?", "What would a secret agent order to blend in at a chai stall?"],
  "UNO Chaos": ["What would your homemade Wild card do?", "What rule would make a round of UNO hilariously unpredictable?"],
  "Volunteer Drive": ["What tiny upgrade could make a neighbourhood nicer in one afternoon?", "What would you put in a small kit to cheer up a community space?"],
  "Wavelength": ["Where on a scale from ‘snack’ to ‘meal’ does a samosa belong, and why?", "What would you use as the midpoint between a whisper and a trumpet?"],
  "Whose Story": ["If someone found the first page of a story about your week, what would it say?", "What object would be the perfect narrator for a story about a café?"],
};

const TYPE_PROMPTS = new Map(Object.entries(EVENT_ICEBREAKERS).map(([name, prompts]) => [typeSlug(name), prompts]));
const TYPE_ALIASES = new Map([
  ["board-games-and-chai", "boards-and-chai"],
  ["run-club", "run-and-coffee"],
  ["running-club", "run-and-coffee"],
]);

const CATEGORY_PROMPTS = new Map<string, Prompts>([
  ["food", ["What dish would you nominate to represent your neighbourhood?", "What would you put on a menu called ‘Things Worth Leaving Home For’?"]],
  ["sports", ["What would be your entrance song for a friendly match?", "What funny award should a sports meetup give out besides first place?"]],
  ["games", ["What would your signature rule be if you invented a game?", "What game-night team name would make everyone laugh before round one?"]],
  ["night", ["What song would be the opening credits for a night out?", "If the night had a signature snack, what would it be?"]],
  ["outing", ["What overlooked spot in your city deserves its own landmark sign?", "What would you put on a postcard from an unexpectedly good day out?"]],
  ["art", ["What ordinary object would you like to see in an art gallery?", "What colour would you use to paint the sound of rain?"]],
  ["film", ["What would your week be called if it were a movie trailer?", "Which ordinary moment would you film like the climax of a thriller?"]],
  ["trips", ["What is the funniest thing you could name a road-trip playlist?", "What harmless souvenir would you bring back from a trip to Mars?"]],
  ["chai", ["What would go on a chai menu inspired by awkward first hellos?", "If your tea could vote on one conversation topic, what would it pick?"]],
  ["tech", ["What unnecessary invention would make your day 5% more fun?", "What button would you add to a keyboard just for the joy of pressing it?"]],
  ["bhakti", ["What everyday sound makes it easier for you to pause and reset?", "What small moment would you put on a playlist called ‘Peace and Quiet’?"]],
  ["fitness", ["What would your five-minute warm-up be called if it were a TV show?", "What song would make a stretch feel unnecessarily dramatic?"]],
  ["music", ["What song would you choose to soundtrack a very dramatic chai pour?", "If the room could have an opening song before anyone spoke, what would you play?"]],
  ["dance", ["What everyday movement would make a brilliant dance step?", "What song would you play to lure a shy chair onto the dance floor?"]],
  ["comedy", ["What everyday annoyance deserves its own stand-up special?", "What object would you invite as the surprise guest on a comedy panel?"]],
  ["books", ["What would you title a book narrated by a library card?", "What line would you put on the back of a book about a very ordinary day?"]],
  ["workshop", ["What silly object would you proudly make in your first workshop?", "What everyday thing would you like to learn to make from scratch?"]],
  ["networking", ["What oddly specific skill would you put on a very honest business card?", "What low-stakes question would you print on a name tag?"]],
  ["volunteer", ["What small act makes a public place feel a bit more welcoming?", "What helpful thing would you build if you had one hour and a few neighbours?"]],
]);

const OTHER_PROMPTS: Prompts = [
  "What unusual job would you give a mascot for this meetup?",
  "If this meetup had a tiny souvenir, what would you want it to be?",
];

export function seatIcebreaker(event: Pick<MeetEvent, "id" | "title" | "eventType" | "cat">): string {
  const title = typeSlug(event.title.split(" · ")[0]);
  const prompts = TYPE_PROMPTS.get(typeSlug(event.eventType ?? ""))
    ?? TYPE_PROMPTS.get(TYPE_ALIASES.get(title) ?? title)
    ?? CATEGORY_PROMPTS.get(event.cat)
    ?? OTHER_PROMPTS;
  // Use the dated event's ID so a refresh or a failed request doesn't change the question.
  return prompts[Math.floor(hash(event.id) / 17) % prompts.length];
}

const QUESTION_PREFIX = "Q: ";
const ANSWER_PREFIX = "\nA: ";

// Store the original prompt with the reply in the existing 300-character field.
export const seatIcebreakerLimit = (question: string) => 300 - QUESTION_PREFIX.length - question.length - ANSWER_PREFIX.length;

export function formatSeatIcebreaker(question: string, answer: string): string | null {
  const reply = answer.trim().slice(0, seatIcebreakerLimit(question)).trimEnd();
  return reply ? `${QUESTION_PREFIX}${question}${ANSWER_PREFIX}${reply}` : null;
}

export function readSeatIcebreaker(value: string): { question?: string; answer: string } {
  const separator = value.indexOf(ANSWER_PREFIX);
  if (!value.startsWith(QUESTION_PREFIX) || separator < 0) return { answer: value };
  return { question: value.slice(QUESTION_PREFIX.length, separator), answer: value.slice(separator + ANSWER_PREFIX.length) };
}
