import { hash, typeSlug, type MeetEvent } from "./events";

type Prompts = readonly [string, string];

// Two original prompts per event format. Keep answers easy even for first-timers.
export const EVENT_ICEBREAKERS: Readonly<Record<string, Prompts>> = {
  "2AM Deep Talks": ["What’s a topic you could talk about for hours?", "What’s something you’ve changed your mind about lately?"],
  "Acoustic Jam": ["Which song would you bring to an acoustic jam?", "Do you play, sing, or prefer to listen at a jam?"],
  "Back-to-Back Draw": ["Do you prefer drawing or giving the directions?", "What’s one thing you enjoy about drawing with friends?"],
  "Bluff & Deal": ["Which card game would you teach a first-timer?", "Do you play cards for the strategy or the company?"],
  "Boards & Chai": ["Which board game always gets your group laughing?", "What board game have you been wanting to try?"],
  "Bollywood Charades": ["What film would you pick for the first round of charades?", "What movie scene could you act out from memory?"],
  "Bonfire Jam": ["What song belongs on your bonfire playlist?", "What do you enjoy most about a night around a fire?"],
  "Book Swap": ["Which book would you bring to swap?", "What kind of book would you love to take home?"],
  "Books & Bites": ["What book have you recommended recently?", "Do you have a favourite spot to read over lunch?"],
  "Bowling Bash": ["Have you been bowling before, or is this your first time?", "What do you enjoy about a friendly bowling game?"],
  "Cake Painting": ["What colours would you pick for your cake?", "Would you paint a pattern, flowers, or something else?"],
  "Candle Making": ["What scent would you like to put in your candle?", "Where would you use the candle you make?"],
  "Chai & Poetry": ["Is there a poem or lyric that’s stayed with you?", "What would you enjoy hearing someone read over chai?"],
  "Chugli Club": ["What’s a funny story from your week?", "What’s a conversation topic that always livens up your group chat?"],
  "City Scavenger Hunt": ["Do you prefer solving clues or spotting hidden details?", "Which part of the city would you enjoy exploring on foot?"],
  "Coffee Rave": ["What would you order before heading to the dance floor?", "What track always gets you dancing?"],
  "Cooking Club": ["What’s one dish you’d like to learn to cook?", "What do you love making for other people?"],
  "Craft & Chill": ["What’s a small thing you’d enjoy making by hand?", "Is there a craft you’ve always wanted to try?"],
  "Cycling Club": ["Do you like a relaxed ride or a longer challenge?", "Where do you usually cycle when you have a free morning?"],
  "Escape Room": ["What kind of puzzles do you enjoy solving?", "What part of an escape room sounds most fun to you?"],
  "Fake Shaadi": ["What’s your favourite wedding-floor song?", "What’s one part of a wedding party you always enjoy?"],
  "Find Your Pair": ["What usually helps you connect with someone new?", "What’s an interest you’d love to find in common with someone?"],
  "Go-Karting Night": ["What are you looking forward to most about go-karting?", "Have you tried go-karting before?"],
  "GTA-Goat": ["What do you enjoy most about open-world games?", "Do you prefer exploring a game or finishing its missions?"],
  "Heritage Walk": ["What would you like to learn about the city’s history?", "What part of the old city would you love to explore?"],
  "Home Cinema": ["What film would you happily watch with a room full of strangers?", "What makes a movie night memorable for you?"],
  "Hoop & Chill": ["Do you play basketball often or want to give it a try?", "What’s your favourite part of a casual basketball game?"],
  "Hot Seat": ["Which lighthearted topic would you happily answer questions about?", "What’s one thing friends often ask your opinion on?"],
  "Hot Takes Night": ["What’s a small opinion you enjoy debating with friends?", "What everyday topic would make a fun debate?"],
  "Human Bingo": ["What unexpected hobby could earn you a bingo square?", "What’s one fun fact people are surprised to learn about you?"],
  "Improv Comedy": ["Is there an improv game you’d like to try?", "What kind of comedy makes you laugh most?"],
  "Introverts' Dinner": ["What helps you feel comfortable at a dinner with new people?", "What’s a dinner-table topic you always enjoy?"],
  "Jenga Questions": ["What question would you put on a Jenga block?", "What do you enjoy about games that get people talking?"],
  "Karaoke Chaos": ["What’s your go-to karaoke song?", "Would you rather sing solo or bring someone up for a duet?"],
  "Laser Tag": ["Do you like playing offence or helping your team defend?", "What are you most looking forward to about laser tag?"],
  "Life & Lunch": ["What’s one small win you’d bring to the lunch table?", "What’s a lunch conversation you’d love to have?"],
  "Listening Party": ["What album would you choose to listen to from start to finish?", "Is there a song you hear differently with headphones on?"],
  "Mafia Night": ["Do you like spotting clues or making a convincing bluff?", "What makes a round of Mafia fun for you?"],
  "Most Likely To": ["What friendly superlative would your friends give you?", "What kind of Most Likely To question makes your group laugh?"],
  "Movie Pitch": ["What kind of story would you pitch as a film?", "What genre would you want your group to pitch?"],
  "Murder Mystery": ["What’s your favourite kind of mystery to solve?", "Would you rather play a detective or a suspect?"],
  "Mystery Dinner": ["What’s your favourite part of a themed dinner?", "What would make a mystery dinner memorable for you?"],
  "Open Mic": ["What would you like to hear at an open mic?", "Would you rather perform, listen, or decide on the night?"],
  "Origami & Coffee": ["What paper shape would you like to learn to fold?", "Do you have a favourite drink for a creative afternoon?"],
  "Photo Walk": ["What do you most enjoy photographing on a walk?", "What detail do you often notice when others walk past?"],
  "Pickleball & Dinner": ["Have you tried pickleball before?", "Are you more excited for the match or for dinner together?"],
  "Potluck Picnic": ["What dish would you bring to a potluck?", "What’s your favourite place for an outdoor picnic?"],
  "Pottery & Chai": ["What would you like to make out of clay?", "Would you prefer to make something to use or something to display?"],
  "PowerPoint Night": ["What topic could you give a fun two-minute talk about?", "What surprising subject would you enjoy hearing a short talk on?"],
  "Quiz Night": ["Which quiz round would you want to play first?", "What’s one subject your friends count on you to know?"],
  "Rage Room": ["What kind of music would you put on for a rage room session?", "What sounds most fun about trying a rage room?"],
  "Rock Climbing": ["What are you hoping to try on the climbing wall?", "Are you new to climbing or have you climbed before?"],
  "Run & Coffee": ["What pace feels comfortable for a social run?", "What makes getting out for a morning run worth it?"],
  "Salsa Social": ["What would you enjoy learning on the dance floor?", "Is salsa new to you or have you danced it before?"],
  "Silent Reading": ["What are you reading right now?", "What’s your ideal spot for a quiet hour of reading?"],
  "Sip & Paint": ["What would you like to paint if you could pick any subject?", "Do you tend to start a painting with colours or with an outline?"],
  "Sketch Walk": ["What would you stop to sketch on a walk?", "What do you usually notice first when you draw a place?"],
  "Smash & Chai": ["Would you prefer a relaxed rally or a doubles match?", "What do you enjoy about playing badminton with new people?"],
  "Spyfall": ["Do you prefer asking questions or guessing the location?", "Which kind of setting would make a good Spyfall round?"],
  "Stargazing Trip": ["What would you most like to see in the night sky?", "What do you enjoy about a night away from city lights?"],
  "Street Food Walk": ["What’s the first snack you’d look for on a food walk?", "Is there a street food you’ve been meaning to try?"],
  "Sunday Breakfast Club": ["What’s your ideal Sunday breakfast?", "What makes a slow Sunday morning feel right to you?"],
  "Sunrise Trek": ["What do you look forward to on an early morning hike?", "Do you prefer an easy trail or a bit of a climb?"],
  "Supper Club": ["What dish always makes you feel at home?", "What would you love to try at a shared dinner table?"],
  "Techies Unwind": ["What’s a small tech tip you wish more people knew?", "What’s something you’ve enjoyed making or learning recently?"],
  "Tote Painting": ["What design would you put on a tote you’d use every day?", "What three colours would you pick for a painted tote?"],
  "Turf Showdown": ["Which turf game do you most enjoy playing?", "Would you rather play a casual match or learn the basics?"],
  "Two Truths, Lie": ["What’s a surprising fact about you that sounds made up?", "What kind of story makes you unsure whether to believe it?"],
  "Undercover": ["Do you enjoy giving clues or figuring out who’s bluffing?", "What’s a good topic for a word guessing game?"],
  "UNO Chaos": ["What house rule makes UNO more fun for your group?", "Do you like a quick round of UNO or a longer game?"],
  "Vision Board": ["What’s one thing you’d love to make time for in 2027?", "What is a word or theme you want your vision board to represent?"],
  "Volunteer Drive": ["What’s one cause you’d like to give time to?", "What would make volunteering with a new group feel welcoming?"],
  "Wavelength": ["What kind of topic would help your team think alike?", "What’s a clue you could give for a perfect weekend?"],
  "Whose Story": ["What’s a short story you love telling friends?", "Is there a story from your hometown you enjoy hearing?"],
};

const TYPE_PROMPTS = new Map(Object.entries(EVENT_ICEBREAKERS).map(([name, prompts]) => [typeSlug(name), prompts]));
const TYPE_ALIASES = new Map([
  ["board-games-and-chai", "boards-and-chai"],
  ["run-club", "run-and-coffee"],
  ["running-club", "run-and-coffee"],
]);

const CATEGORY_PROMPTS = new Map<string, Prompts>([
  ["food", ["What food are you always happy to share?", "Is there a dish you’d love to try at this meetup?"]],
  ["sports", ["What do you enjoy about playing with a new group?", "Is there a skill you’d like to practise during this session?"]],
  ["games", ["What sort of games do you enjoy playing with friends?", "Do you prefer team games or playing one on one?"]],
  ["night", ["What’s your idea of a fun night out?", "What kind of music would you like to hear tonight?"]],
  ["outing", ["What do you enjoy about exploring somewhere new?", "What are you most curious to see on this outing?"]],
  ["art", ["What kind of art do you enjoy or want to try?", "Is there something you’d like to create at this meetup?"]],
  ["film", ["What kind of film do you most enjoy watching with others?", "What movie have you recommended to a friend lately?"]],
  ["trips", ["What made you want to join this trip?", "What are you most looking forward to on the trip?"]],
  ["chai", ["How do you like your chai?", "What kind of conversation do you enjoy over chai?"]],
  ["tech", ["What’s a tool you use that you’d recommend to someone?", "Is there a tech topic you’d enjoy chatting about?"]],
  ["bhakti", ["What’s a song or practice that helps you slow down?", "What drew you to this gathering?"]],
  ["fitness", ["What kind of movement do you most enjoy?", "What would make this session feel like a good start for you?"]],
  ["music", ["What song would you put on the playlist for this meetup?", "What song or artist have you been listening to lately?"]],
  ["dance", ["Is there a dance style you’ve wanted to learn?", "What usually gets you onto the dance floor?"]],
  ["comedy", ["Who or what never fails to make you laugh?", "What kind of comedy do you most enjoy watching?"]],
  ["books", ["What’s a book you wish more people had read?", "What type of story do you usually pick up first?"]],
  ["workshop", ["What are you hoping to learn at this workshop?", "Is this your first time trying this activity?"]],
  ["networking", ["What’s something you’d be happy to talk about with someone new?", "What kind of people or interests would you like to meet here?"]],
  ["volunteer", ["What kind of community work interests you?", "What made you choose this volunteer meetup?"]],
]);

const OTHER_PROMPTS: Prompts = [
  "What caught your eye about this meetup?",
  "What would make this meetup a good experience for you?",
];

export function seatIcebreaker(event: Pick<MeetEvent, "id" | "title" | "eventType" | "cat">): string {
  const title = typeSlug(event.title.split(" · ")[0]);
  const category = /(^|-)(trip|jibhi|shoja|sojha)(-|$)/.test(title) ? "trips" : event.cat;
  const prompts = TYPE_PROMPTS.get(typeSlug(event.eventType ?? ""))
    ?? TYPE_PROMPTS.get(TYPE_ALIASES.get(title) ?? title)
    ?? CATEGORY_PROMPTS.get(category)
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
