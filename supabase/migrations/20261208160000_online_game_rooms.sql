-- Room state and unrevealed answers are read only through member-scoped RPCs.
create table private.game_catalog (
  game text primary key, mode text not null, minimum int not null, cards jsonb not null
);
create table private.game_rooms (
  code text primary key default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  game text not null references private.game_catalog, host_id uuid not null,
  request_id uuid not null, creator uuid not null, unique (creator,request_id),
  phase text not null default 'lobby', round_no int not null default 0,
  revision int not null default 0, card jsonb not null default '{}',
  actor uuid, result text not null default '', history text[] not null default '{}',
  deadline timestamptz, expires timestamptz not null default now()+interval '24 hours'
);
create table private.game_players (
  code text references private.game_rooms on delete cascade, player uuid not null,
  seat bigint generated always as identity, name text not null, secret text,
  reply text, alive boolean not null default true, score int not null default 0,
  partner uuid, insight text, seen_at timestamptz not null default clock_timestamp(), primary key(code,player)
);
create index game_players_account on private.game_players(player);
create table private.game_lines (
  id bigint generated always as identity primary key,
  code text not null references private.game_rooms on delete cascade,
  round_no int not null, player uuid not null, recipient uuid, name text not null, body text not null,
  sent_at timestamptz not null default now()
);
create index game_lines_room on private.game_lines(code,round_no,id desc);
alter table private.game_rooms enable row level security;
alter table private.game_players enable row level security;
alter table private.game_lines enable row level security;
alter table private.game_catalog enable row level security;
revoke all on private.game_rooms, private.game_catalog, private.game_players, private.game_lines from public, anon, authenticated;

-- Prompt pool from the Minglos game catalogue. Private answers stay server-side.
insert into private.game_catalog values
('first-table','table',2,'[{"q":"What did you almost cancel tonight for?"},{"q":"What''s your go-to chai or coffee order, and why is it correct?"},{"q":"Which app do you open first in the morning?"},{"q":"What''s the last thing you laughed at way too hard?"},{"q":"What''s your comfort food after a bad day?"},{"q":"What''s a small thing that instantly makes your day better?"},{"q":"What would your friends say you''re weirdly good at?"},{"q":"Best thing you''ve eaten this month?"},{"q":"Where do you take someone who''s new to the city?"},{"q":"Which street food stall would you defend with your life?"},{"q":"What''s one thing about this city nobody warned you about?"},{"q":"Your favourite place to watch the sunset here?"},{"q":"Which neighbourhood would you live in if rent didn''t exist?"},{"q":"What do you miss most from your hometown?"},{"q":"One hidden spot you''d only tell your closest friends about?"},{"q":"Everyone: rate your week out of 10 using only a hand gesture."},{"q":"Guess the job of the person on your left. They reveal after."},{"q":"Hum a song. The table guesses it in 3 tries."},{"q":"Two people swap one fun fact. Everyone guesses whose it was."},{"q":"Describe your day using only movie titles."},{"q":"Point at the person most likely to adopt three dogs."},{"q":"What''s something you changed your mind about recently?"},{"q":"Who shaped you most without knowing it?"},{"q":"What does a good friendship look like to you now?"},{"q":"What would you do with a year off and enough money?"},{"q":"What are you quietly proud of this year?"},{"q":"What''s a fear you''ve grown out of?"},{"q":"Speed round: everyone answers the next card in one word."},{"q":"The person who answers next picks who goes after them."},{"q":"Swap seats with someone you haven''t talked to yet."},{"q":"Ask the table any question. Anyone may answer or pass."}]'::jsonb),
('house-party','table',2,'[{"q":"Most chaotic party you''ve ever been to?"},{"q":"What''s your signature move on the dance floor?"},{"q":"What''s your karaoke song, no hesitation?"},{"q":"The worst gift you''ve ever received?"},{"q":"Biggest ''it seemed like a good idea at the time'' story?"},{"q":"What song would play when you walk into a room?"},{"q":"Your most used emoji and what it says about you?"},{"q":"If you want to, share a photo you are comfortable showing. Or describe a favourite memory."},{"q":"Speak only in questions until your next turn."},{"q":"Give a 20-second toast to the person on your right."},{"q":"Do your best runway walk to the kitchen and back."},{"q":"Everyone points at who''d survive longest in a zombie film."},{"q":"Read an invented text in a dramatic voice. Keep real messages private."},{"q":"Pick a song. Everyone dances for 15 seconds."},{"q":"Teach the table a move. Anyone who wants to can copy."},{"q":"Narrate what the person opposite is doing like a cricket commentator."},{"q":"Group photo! Everyone does their worst pose."},{"q":"Swap seats clockwise. Now."},{"q":"Next person to laugh answers the next two cards."},{"q":"Make up a handshake with the person next to you."}]'::jsonb),
('deep-end','table',2,'[{"q":"What''s a song that takes you straight back to a moment?"},{"q":"Which year of your life would you replay?"},{"q":"What does a perfect slow Sunday look like?"},{"q":"Who do you text first with good news?"},{"q":"What''s something you wish more people asked you about?"},{"q":"When did you last feel completely yourself?"},{"q":"What''s a belief you inherited and later let go of?"},{"q":"What do you need more of right now?"},{"q":"What''s the kindest thing a stranger has done for you?"},{"q":"What would younger you be surprised by today?"},{"q":"What''s a risk you''re glad you took?"},{"q":"Where do you feel most at home, and is it a place?"},{"q":"What''s hard for you that looks easy from outside?"},{"q":"What are you looking forward to this year?"},{"q":"What advice would you give someone moving to a new city alone?"},{"q":"Everyone shares one thing they appreciate about tonight."},{"q":"Pass. The next person answers your card instead."}]'::jsonb),
('this-or-that','poll',2,'[{"q":"Sunrise trek or midnight drive?","options":["Sunrise trek","midnight drive"]},{"q":"Pani puri or pav bhaji?","options":["Pani puri","pav bhaji"]},{"q":"Mountains or beaches?","options":["Mountains","beaches"]},{"q":"Plan everything or wing it?","options":["Plan everything","wing it"]},{"q":"Call or voice note?","options":["Call","voice note"]},{"q":"Early bird or night owl?","options":["Early bird","night owl"]},{"q":"Books or podcasts?","options":["Books","podcasts"]},{"q":"Chai or coffee?","options":["Chai","coffee"]},{"q":"Window seat or aisle?","options":["Window seat","aisle"]},{"q":"Dance floor or deep chat in the corner?","options":["Dance floor","deep chat in the corner"]},{"q":"Rain or winter?","options":["Rain","winter"]},{"q":"Dogs or cats?","options":["Dogs","cats"]},{"q":"Old Bollywood or new?","options":["Old Bollywood","new"]},{"q":"Home-cooked or street food?","options":["Home-cooked","street food"]},{"q":"Text back instantly or in three days?","options":["Text back instantly","in three days"]},{"q":"Board games or video games?","options":["Board games","video games"]},{"q":"Road trip or flight?","options":["Road trip","flight"]},{"q":"Big group or table of four?","options":["Big group","table of four"]},{"q":"Sweet or spicy?","options":["Sweet","spicy"]},{"q":"Rooftop or garden?","options":["Rooftop","garden"]}]'::jsonb),
('never-have-i-ever','poll',2,'[{"q":"Never have I ever missed a train or flight.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever laughed so hard I cried in public.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever sung karaoke.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever eaten pani puri every day for a week.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever fallen asleep in a cinema.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever cooked a full meal for someone.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever gone on a solo trip.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever been on TV or in a newspaper.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever lost my phone in an auto.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever danced at a stranger''s wedding.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever finished a series in one day.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever climbed a fort at sunrise.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever pretended to know a song.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever sent a text to the wrong person.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever lied about my age.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever stalked an ex''s playlist.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever ghosted a group chat.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever rehearsed a conversation in the shower.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever cancelled plans to stay in bed.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever had a crush on a teacher.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever faked being sick.","options":["I have","I haven’t","Pass"]},{"q":"Never have I ever cried at an ad.","options":["I have","I haven’t","Pass"]},{"q":"Everyone with all fingers up picks the next card''s reader.","options":["I have","I haven’t","Pass"]},{"q":"Last person to put a finger down tells a story.","options":["I have","I haven’t","Pass"]}]'::jsonb),
('truth-or-dare','table',2,'[{"q":"What''s the most useless thing you''re proud of?"},{"q":"What''s your most irrational fear?"},{"q":"Which app would you delete last?"},{"q":"What''s a hobby you secretly want to try?"},{"q":"What was your first impression of someone at this table?"},{"q":"What''s your guilty-pleasure song?"},{"q":"What''s the longest you''ve gone without your phone?"},{"q":"What''s the best compliment you''ve ever got?"},{"q":"Who here would you call in an emergency, and why?"},{"q":"What''s something you''re bad at but love doing?"},{"q":"What''s the weirdest thing in your search history this week?"},{"q":"What made you say yes to tonight?"},{"q":"Do your best dance move for 10 seconds."},{"q":"Speak in a news-anchor voice for the next 2 minutes."},{"q":"Let the table suggest a phone wallpaper. You choose whether to use it."},{"q":"Give everyone a nickname. They''re official now."},{"q":"Do an impression of someone famous until someone guesses."},{"q":"Sing the first line of the last song you played."},{"q":"Compliment every person at the table in one sentence each."},{"q":"Pretend to take everyone’s chai order like a dramatic café host."},{"q":"Tell a joke. If nobody laughs, tell another."},{"q":"Talk without using the letter ''S'' until your next turn."}]'::jsonb),
('speed-friending','pairs',4,'[{"q":"What brought you to this city?"},{"q":"What''s the best thing that happened to you this week?"},{"q":"What are you nerdy about?"},{"q":"What would you do on a free Tuesday?"},{"q":"Last trip you took?"},{"q":"What''s on your bucket list for this year?"},{"q":"Which song is stuck in your head?"},{"q":"What''s a skill you''d love to learn?"}]'::jsonb),
('undercover','undercover',4,'[{"a":"Chai","b":"Coffee"},{"a":"Samosa","b":"Kachori"},{"a":"Garba","b":"Bhangra"},{"a":"Jaipur","b":"Udaipur"},{"a":"Auto","b":"Cab"},{"a":"Lassi","b":"Chaas"},{"a":"Diwali","b":"Holi"},{"a":"Cricket","b":"Football"},{"a":"Instagram","b":"Snapchat"},{"a":"Wedding","b":"Engagement"},{"a":"Mango","b":"Papaya"},{"a":"Pizza","b":"Burger"},{"a":"Beach","b":"Pool"},{"a":"Netflix","b":"YouTube"},{"a":"Rickshaw","b":"Scooter"},{"a":"Paneer","b":"Tofu"},{"a":"Mehendi","b":"Haldi"},{"a":"Gym","b":"Yoga"},{"a":"Kite","b":"Balloon"},{"a":"Library","b":"Bookstore"},{"a":"Thali","b":"Buffet"},{"a":"Train","b":"Bus"},{"a":"Dosa","b":"Uttapam"}]'::jsonb),
('mafia','mafia',5,'[{}]'::jsonb),
('heads-up','head',2,'[{"a":"Sholay"},{"a":"DDLJ"},{"a":"3 Idiots"},{"a":"Lagaan"},{"a":"Zindagi Na Milegi Dobara"},{"a":"Queen"},{"a":"Dangal"},{"a":"Jab We Met"},{"a":"Andhadhun"},{"a":"Gully Boy"},{"a":"Yeh Jawaani Hai Deewani"},{"a":"Kal Ho Naa Ho"},{"a":"Munna Bhai MBBS"},{"a":"Chak De India"},{"a":"Barfi"},{"a":"Wake Up Sid"},{"a":"Dil Chahta Hai"},{"a":"Hera Pheri"},{"a":"Taare Zameen Par"},{"a":"Rang De Basanti"},{"a":"Pani puri"},{"a":"Dal baati"},{"a":"Dhokla"},{"a":"Pyaaz kachori"},{"a":"Biryani"},{"a":"Chole bhature"},{"a":"Ghewar"},{"a":"Thepla"},{"a":"Fafda"},{"a":"Masala dosa"},{"a":"Rajma chawal"},{"a":"Pav bhaji"},{"a":"Jalebi"},{"a":"Momos"},{"a":"Khandvi"},{"a":"Ker sangri"},{"a":"Vada pav"},{"a":"Rasgulla"},{"a":"Brushing teeth"},{"a":"Riding a camel"},{"a":"Bargaining at a market"},{"a":"Taking a selfie"},{"a":"Flying a kite"},{"a":"Doing garba"},{"a":"Missing the bus"},{"a":"Cooking rotis"},{"a":"Losing the TV remote"},{"a":"Stuck in traffic"},{"a":"Wedding dance"},{"a":"Getting caught napping"},{"a":"Traffic signal"},{"a":"Auto stand"},{"a":"Chai tapri"},{"a":"Metro"},{"a":"Rooftop café"},{"a":"Old fort"},{"a":"Street dog"},{"a":"Flyover"},{"a":"Mall"},{"a":"Night market"},{"a":"Temple bell"},{"a":"Paan shop"}]'::jsonb),
('hot-seat','turn',2,'[{"q":"Last thing you googled?"},{"q":"Best holiday ever?"},{"q":"Who''s your celebrity crush?"},{"q":"Your most-played song?"},{"q":"Dream job as a kid?"},{"q":"Weirdest food you love?"},{"q":"Biggest pet peeve?"},{"q":"Favourite word?"},{"q":"Your hidden talent?"},{"q":"Something you''d never eat?"},{"q":"Morning person or night person?"},{"q":"First concert you went to?"},{"q":"What would you name a boat?"},{"q":"Your useless superpower?"},{"q":"Last thing that made you cry?"},{"q":"Best advice you''ve received?"},{"q":"What''s in your bag right now?"},{"q":"Most used app?"},{"q":"Favourite festival?"},{"q":"Cats or dogs, and why are you wrong?"},{"q":"Your ideal Sunday?"},{"q":"Most embarrassing ringtone you''ve had?"}]'::jsonb),
('would-you-rather','poll',3,'[{"q":"Which would you rather?","options":["Only eat street food forever","Only eat home food forever"]},{"q":"Which would you rather?","options":["Live without music","Live without movies"]},{"q":"Which would you rather?","options":["Always be 10 minutes late","Always be 30 minutes early"]},{"q":"Which would you rather?","options":["Speak every language","Play every instrument"]},{"q":"Which would you rather?","options":["Have a rewind button","Have a pause button"]},{"q":"Which would you rather?","options":["Be famous on Instagram","Be rich and unknown"]},{"q":"Which would you rather?","options":["Never use your phone again","Never use your laptop again"]},{"q":"Which would you rather?","options":["Live in the mountains","Live by the sea"]},{"q":"Which would you rather?","options":["Know how you''ll die","Know when you''ll die"]},{"q":"Which would you rather?","options":["Have no AC in summer","No heater in winter"]},{"q":"Which would you rather?","options":["Sing every word you say","Dance everywhere you walk"]},{"q":"Which would you rather?","options":["Lose your phone","Lose your wallet"]},{"q":"Which would you rather?","options":["Be the funniest person at the table","Be the smartest"]},{"q":"Which would you rather?","options":["Only text","Only call"]},{"q":"Which would you rather?","options":["Travel the world alone","Never leave your city with friends"]},{"q":"Which would you rather?","options":["Give up chai","Give up sweets"]}]'::jsonb),
('emoji-charades','guess',2,'[{"q":"🦁👑","a":"The Lion King"},{"q":"🚢🧊💔","a":"Titanic"},{"q":"👨‍🎓👨‍🎓👨‍🎓","a":"3 Idiots"},{"q":"🏏🇮🇳🏆","a":"Lagaan"},{"q":"🤼‍♀️👧👧🥇","a":"Dangal"},{"q":"🚂💃🌧️","a":"Chaiyya Chaiyya"},{"q":"🕷️👨","a":"Spider-Man"},{"q":"❄️👸⛄","a":"Frozen"},{"q":"🚗🇪🇸👬👬","a":"Zindagi Na Milegi Dobara"},{"q":"👰✈️🇫🇷","a":"Queen"},{"q":"🦖🏝️","a":"Jurassic Park"},{"q":"🧙‍♂️💍🌋","a":"The Lord of the Rings"},{"q":"🏑👩‍👩‍👧‍👧🇮🇳","a":"Chak De India"},{"q":"🧑‍🚀🌌⏳","a":"Interstellar"},{"q":"🐭👨‍🍳","a":"Ratatouille"},{"q":"🎤🛺🔥","a":"Gully Boy"},{"q":"👻🏠😂","a":"Bhool Bhulaiyaa"},{"q":"🦈🌊","a":"Jaws"}]'::jsonb),
('two-truths','truths',2,'[{}]'::jsonb),
('secret-vote','vote',3,'[{"q":"Most likely to become famous?"},{"q":"Most likely to cry at a movie?"},{"q":"Most likely to get lost on the way here?"},{"q":"Most likely to start a business?"},{"q":"Most likely to be late to their own wedding?"},{"q":"Most likely to adopt five pets?"},{"q":"Most likely to win a dance-off?"},{"q":"Most likely to survive in the wild?"},{"q":"Most likely to text back in 3 days?"},{"q":"Most likely to plan the next meetup?"},{"q":"Best person to be stuck in a lift with?"},{"q":"Most likely to order for the whole table?"}]'::jsonb),
('spin','turn',2,'[{"q":"Tell the table your most embarrassing school memory."},{"q":"Give a genuine compliment to the person on your left."},{"q":"Do your best impression of someone famous."},{"q":"Share the last photo you took and its story."},{"q":"Sing the chorus of any song."},{"q":"Say something nice about every person at the table."},{"q":"Tell us your worst haircut story."},{"q":"Speak in an accent until your next turn."},{"q":"Share a fun fact nobody here knows."},{"q":"Do 5 seconds of your best dance move."},{"q":"What''s your toxic trait? Be honest."},{"q":"Swap seats with anyone you choose."}]'::jsonb),
('antakshari','song',2,'[{"q":"A"},{"q":"A"},{"q":"B"},{"q":"B"},{"q":"C"},{"q":"D"},{"q":"D"},{"q":"E"},{"q":"G"},{"q":"H"},{"q":"J"},{"q":"K"},{"q":"K"},{"q":"L"},{"q":"M"},{"q":"M"},{"q":"N"},{"q":"P"},{"q":"P"},{"q":"R"},{"q":"S"},{"q":"S"},{"q":"T"},{"q":"T"},{"q":"Y"},{"q":"Z"}]'::jsonb),
('taboo','clue',2,'[{"a":"Chai","avoid":["tea","milk","cup","morning"]},{"a":"Cricket","avoid":["bat","ball","Kohli","wicket"]},{"a":"Wedding","avoid":["bride","groom","shaadi","marriage"]},{"a":"Auto","avoid":["rickshaw","three","driver","meter"]},{"a":"Diwali","avoid":["lights","festival","crackers","diya"]},{"a":"Selfie","avoid":["photo","phone","camera","pose"]},{"a":"Monsoon","avoid":["rain","umbrella","season","wet"]},{"a":"Netflix","avoid":["series","watch","binge","movie"]},{"a":"Mehendi","avoid":["henna","hands","design","wedding"]},{"a":"Jalebi","avoid":["sweet","orange","sugar","fried"]},{"a":"Gym","avoid":["workout","weights","exercise","muscles"]},{"a":"Traffic","avoid":["cars","jam","signal","road"]},{"a":"Garba","avoid":["dance","Navratri","dandiya","Gujarat"]},{"a":"Instagram","avoid":["photo","app","reels","followers"]},{"a":"Haldi","avoid":["yellow","turmeric","wedding","ceremony"]},{"a":"Pizza","avoid":["cheese","Italian","slice","Domino''s"]},{"a":"Exam","avoid":["test","study","marks","school"]},{"a":"Kite","avoid":["fly","string","Uttarayan","sky"]},{"a":"Fort","avoid":["Amer","king","palace","walls"]},{"a":"Biryani","avoid":["rice","Hyderabad","chicken","spices"]},{"a":"WhatsApp","avoid":["message","chat","group","app"]},{"a":"Camel","avoid":["desert","hump","Rajasthan","ride"]},{"a":"Holi","avoid":["colours","festival","gulal","water"]},{"a":"Metro","avoid":["train","station","card","underground"]}]'::jsonb),
('dumb-charades','clue',2,'[{"a":"Sholay"},{"a":"Dilwale Dulhania Le Jayenge"},{"a":"Kuch Kuch Hota Hai"},{"a":"3 Idiots"},{"a":"Lagaan"},{"a":"Kabhi Khushi Kabhie Gham"},{"a":"Jab We Met"},{"a":"Dangal"},{"a":"Queen"},{"a":"Barfi"},{"a":"PK"},{"a":"Baahubali"},{"a":"Chennai Express"},{"a":"Om Shanti Om"},{"a":"Taare Zameen Par"},{"a":"Rang De Basanti"},{"a":"Andaz Apna Apna"},{"a":"Hum Aapke Hain Koun"},{"a":"Golmaal"},{"a":"Dil Chahta Hai"},{"a":"Bajrangi Bhaijaan"},{"a":"Zindagi Na Milegi Dobara"},{"a":"Kal Ho Naa Ho"},{"a":"Munna Bhai MBBS"},{"a":"Yeh Jawaani Hai Deewani"},{"a":"Stree"},{"a":"Tumbbad"},{"a":"Swades"},{"a":"Rockstar"},{"a":"Kahaani"},{"a":"Gully Boy"},{"a":"Hera Pheri"},{"a":"Main Hoon Na"},{"a":"Devdas"}]'::jsonb),
('trivia','guess',2,'[{"q":"Which city is called the Pink City?","a":"Jaipur"},{"q":"Which river flows through Ahmedabad?","a":"Sabarmati"},{"q":"How many players are on a cricket team on the field?","a":"11"},{"q":"What is the national animal of India?","a":"Tiger"},{"q":"Which planet is known as the Red Planet?","a":"Mars"},{"q":"What do bees make?","a":"Honey"},{"q":"Which festival is called the festival of lights?","a":"Diwali"},{"q":"How many states does India have?","a":"28"},{"q":"What is the capital of Japan?","a":"Tokyo"},{"q":"Which instrument has 88 keys?","a":"Piano"},{"q":"Who wrote the Indian national anthem?","a":"Rabindranath Tagore"},{"q":"Which ocean is the largest?","a":"Pacific"},{"q":"What is the boiling point of water in Celsius?","a":"100"},{"q":"Which fort in Jaipur sits on a hill above Maota Lake?","a":"Amber (Amer) Fort"},{"q":"Which kite festival is famous in Gujarat?","a":"Uttarayan"},{"q":"How many sides does a hexagon have?","a":"6"},{"q":"Which fruit is called the king of fruits in India?","a":"Mango"},{"q":"What is the largest mammal?","a":"Blue whale"},{"q":"Which Indian dance form comes from Gujarat and is played at Navratri?","a":"Garba"},{"q":"In which sport do you hear ''love'' as a score?","a":"Tennis"},{"q":"What colour do you get mixing blue and yellow?","a":"Green"},{"q":"Which is the longest river in India?","a":"Ganga"},{"q":"How many minutes are in a day?","a":"1,440"},{"q":"Which city hosts the Hawa Mahal?","a":"Jaipur"},{"q":"Which app''s logo is a little ghost?","a":"Snapchat"},{"q":"What is the hardest natural substance?","a":"Diamond"},{"q":"Which month has 28 days in a normal year?","a":"February (all of them do!)"}]'::jsonb),
('word-chain','word',3,'[{"q":"Anything"},{"q":"Food & drinks"},{"q":"Cities & places"},{"q":"Films & songs"}]'::jsonb),
('story-chain','story',3,'[{"q":"The auto driver turned around and said, ''I''ve been waiting for you.''"},{"q":"Nobody expected the wedding to be interrupted by a camel."},{"q":"At exactly 2 am, every phone in Jaipur buzzed at once."},{"q":"The chai tasted different that morning."},{"q":"My nani handed me a map and said, ''Don''t tell your mother.''"}]'::jsonb);

create function public.game_room_enter(p_code text default null,p_game text default null,p_request uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare me uuid := private.current_user_id(); r private.game_rooms; display text;
begin
  if me is null then raise exception 'Log in to play.'; end if;
  if p_code is null then
    perform pg_advisory_xact_lock(hashtext('games:'||me));
    select * into r from private.game_rooms where creator=me and request_id=p_request and expires>now();
    if not found then
      if p_request is null or not exists(select from private.game_catalog where game=p_game) then raise exception 'Choose a game.'; end if;
      delete from private.game_rooms where expires<now();
      if (select count(*) from private.game_rooms where creator=me and phase<>'finished')>=12 then raise exception 'Finish an existing room first.'; end if;
      insert into private.game_rooms(game,host_id,creator,request_id) values(p_game,me,me,p_request) returning * into r;
    end if;
  else
    select * into r from private.game_rooms where code=upper(trim(p_code)) and expires>now() for update;
    if not found then raise exception 'Room not found or expired. Check the code.'; end if;
  end if;
  if exists(select from private.game_players where code=r.code and player=me) then return r.code; end if;
  if r.phase<>'lobby' then raise exception 'This game has started. Ask the host to reopen the lobby.'; end if;
  if (select count(*) from private.game_players where code=r.code)>=30 then raise exception 'This room is full.'; end if;
  select left(display_name,40) into display from public.users where id=me;
  insert into private.game_players(code,player,name) values(r.code,me,case when nullif(trim(display),'') is null or display like '%@%' then 'Player' else display end);
  return r.code;
end $$;

create function public.game_room_list() returns table(code text,game text,phase text)
language sql stable security definer set search_path='' as $$
  select r.code,r.game,r.phase from private.game_rooms r join private.game_players p using(code)
  where p.player=private.current_user_id() and r.expires>now() order by r.expires desc limit 40
$$;

create function public.game_room_view(p_code text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare me uuid:=private.current_user_id(); r private.game_rooms; g private.game_catalog; m private.game_players; clues boolean;
begin
  select * into r from private.game_rooms where code=p_code and expires>now();
  select * into m from private.game_players where code=p_code and player=me;
  if r.code is null or m.player is null then raise exception 'Join the room to see it.'; end if;
  select * into g from private.game_catalog where game=r.game;
  update private.game_players set seen_at=clock_timestamp() where code=p_code and player=me and seen_at<clock_timestamp()-interval '20 seconds';
  clues := r.phase='play' and ((g.mode='head' and me<>r.actor) or (g.mode='clue' and me=r.actor));
  return jsonb_build_object('code',r.code,'game',r.game,'mode',g.mode,'min',g.minimum,'host',r.host_id,'me',me,
    'phase',r.phase,'round',r.round_no,'revision',r.revision,'actor',r.actor,'result',r.result,'deadline',r.deadline,
    'question',r.card->>'q','options',r.card->'options','hint',case when clues then r.card->>'a' end,
    'avoid',case when clues then r.card->'avoid' end,'secret',m.secret,'insight',m.insight,'partner',m.partner,'sent',m.reply is not null,
    'players',(select jsonb_agg(jsonb_build_object('id',p.player,'name',p.name,'seat',p.seat,'alive',p.alive,'score',p.score,'here',p.seen_at>clock_timestamp()-interval '60 seconds') order by p.seat)
      from private.game_players p where p.code=p_code),
    'lines',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'text',l.body) order by l.id)
      from (select * from private.game_lines where code=p_code and round_no=r.round_no and (recipient is null or player=me or recipient=me) order by id desc limit 40) l),'[]'::jsonb));
end $$;

create function private.game_round_open(p_code text) returns void
language plpgsql set search_path='' as $$
<<opening>>
declare r private.game_rooms; g private.game_catalog; card jsonb; ids uuid[]; shuffled uuid[];
  n int; next_round int; actor uuid; i int; j int; mode text; letter text; stage text:='play'; seconds int;
begin
  select * into strict r from private.game_rooms where code=p_code;
  select * into strict g from private.game_catalog where game=r.game;
  mode:=g.mode; next_round:=r.round_no+1;
  select array_agg(player order by seat),array_agg(player order by random()) into ids,shuffled from private.game_players where code=p_code and alive;
  n:=cardinality(ids);
  actor:=ids[1+mod(next_round-1,n)];
  select value into card from jsonb_array_elements(g.cards) order by (value=r.card),random() limit 1;
  update private.game_players set reply=null,partner=null where code=p_code;
  if mode='undercover' and next_round=1 then
    update private.game_players set secret=case when player=shuffled[1] then card->>'b' else card->>'a' end where code=p_code;
    card:=card||jsonb_build_object('spy',shuffled[1]);
  elsif mode='undercover' then card:=r.card;
  elsif mode='mafia' then
    if next_round=1 then
      update private.game_players set secret=case player when shuffled[1] then 'Mafia' when shuffled[2] then 'Doctor' when shuffled[3] then 'Detective' else 'Town' end where code=p_code;
    end if;
    stage:='night';
  elsif mode='pairs' then
    -- Circle scheduling with a bye for an odd number of players.
    if n%2=1 then ids:=array_append(ids,null::uuid); n:=n+1; end if;
    for i in 1..mod(next_round-1,n-1) loop ids:=array[ids[1],ids[n]]||ids[2:n-1]; end loop;
    for i in 1..n/2 loop
      j:=n+1-i;
      update private.game_players set partner=case player when ids[i] then ids[j] else ids[i] end where code=p_code and player in(ids[i],ids[j]);
    end loop;
    seconds:=120;
  elsif mode='song' then
    if cardinality(r.history)>0 then letter:=right(regexp_replace(upper(r.history[cardinality(r.history)]),'[^A-Z]','','g'),1); end if;
    card:=jsonb_build_object('q',coalesce(nullif(letter,''),card->>'q')); seconds:=30;
  elsif mode='word' then
    if next_round>1 then card:=r.card; end if;
    if r.actor is not null then
      select player into actor from private.game_players where code=p_code and alive order by (seat <= (select seat from private.game_players where code=p_code and player=r.actor)),seat limit 1;
    end if;
    seconds:=10;
  elsif mode='story' and next_round>1 then card:=jsonb_build_object('q',r.history[cardinality(r.history)]);
  elsif mode='truths' then stage:='write';
  elsif r.game='spin' then actor:=shuffled[1];
  elsif r.game='hot-seat' or mode in ('clue','head') then seconds:=case when r.game='dumb-charades' then 90 else 60 end;
  elsif r.game='emoji-charades' then seconds:=20;
  end if;
  update private.game_rooms set round_no=next_round, revision=revision+1, phase=stage,game=g.game,
    actor=opening.actor,card=opening.card,result=case when mode='word' then coalesce(r.history[cardinality(r.history)],'') else '' end,
    deadline=case when seconds is not null then clock_timestamp()+make_interval(secs=>seconds) end where code=p_code;
end $$;

create function private.game_result(p_code text, message text, finished boolean default false) returns void
language sql set search_path='' as $$
  update private.game_rooms set phase=case when finished then 'finished' else 'result' end,
    revision=revision+1,result=message,deadline=null where code=p_code
$$;

create function private.game_count_votes(p_code text) returns void
language plpgsql set search_path='' as $$
declare r private.game_rooms; mode text; counts text; winners text[]; out_name text; spy uuid; mafia_live int; alive_count int; total int;
begin
  select * into r from private.game_rooms where code=p_code;
  select g.mode into mode from private.game_catalog g where g.game=r.game;
  if r.phase='night' then
    select p.reply into counts from private.game_players p where p.code=p_code and p.alive and p.secret='Mafia';
    if counts is not null and not exists(select from private.game_players where code=p_code and alive and secret='Doctor' and reply=counts) then
      update private.game_players set alive=false where code=p_code and player=counts::uuid returning name into out_name;
    end if;
    update private.game_players d set insight='Your check: '||t.name||case when t.secret='Mafia' then ' is Mafia.' else ' is town.' end
      from private.game_players t where d.code=p_code and t.code=p_code and d.secret='Detective' and d.reply=t.player::text;
    update private.game_players set reply=null where code=p_code;
    select count(*) into alive_count from private.game_players where code=p_code and alive;
    if alive_count<=2 then perform private.game_result(p_code,'Mafia wins.',true); return; end if;
    update private.game_rooms set phase='day',revision=revision+1,result=coalesce(out_name||' is out.','Everyone survived the night.') where code=p_code;
    return;
  end if;
  with tally as (select reply,count(*) as n from private.game_players where code=p_code and alive and reply is not null group by reply)
    select array_agg(reply order by reply) filter(where n=(select max(n) from tally)),
           string_agg(coalesce((select name from private.game_players where code=p_code and player::text=tally.reply),reply)||' ('||n||')',', ' order by n desc,reply)
      into winners,counts from tally;
  if mode in ('undercover','mafia') then
    if cardinality(winners) is distinct from 1 then
      update private.game_players set reply=null where code=p_code;
      update private.game_rooms set result='Tied vote. Discuss and vote again.',revision=revision+1 where code=p_code;
      return;
    end if;
    update private.game_players set alive=false where code=p_code and player=winners[1]::uuid returning name into out_name;
    select count(*),count(*) filter(where secret='Mafia') into alive_count,mafia_live from private.game_players where code=p_code and alive;
    if mode='undercover' then
      spy:=(r.card->>'spy')::uuid;
      if spy=winners[1]::uuid or alive_count<=3 then
        perform private.game_result(p_code,case when spy=winners[1]::uuid then 'Town wins! ' else 'Undercover wins! ' end||
          (select name from private.game_players where code=p_code and player=spy)||' was undercover.',true); return;
      end if;
    elsif mafia_live=0 or mafia_live*2>=alive_count then
      perform private.game_result(p_code,case when mafia_live=0 then 'Town wins!' else 'Mafia wins!' end,true); return;
    end if;
    perform private.game_result(p_code,out_name||' is out.');
  elsif mode='truths' then
    update private.game_players set score=score+1 where code=p_code and reply=r.card->>'lie';
    select count(*) into total from private.game_players where code=p_code and player<>r.actor and reply is not null and reply<>r.card->>'lie';
    update private.game_players set score=score+total where code=p_code and player=r.actor;
    perform private.game_result(p_code,'The lie was statement '||(r.card->>'lie')||'.');
  elsif mode='table' then
    select string_agg(name||': '||reply,E'\n' order by seat) into counts from private.game_players where code=p_code and reply is not null;
    perform private.game_result(p_code,coalesce(counts,'Everyone passed.'));
  else perform private.game_result(p_code,coalesce(counts,'No votes this round.'));
  end if;
end $$;

create function public.game_room_act(p_code text,p_action text,p_revision int,p_value text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=private.current_user_id(); r private.game_rooms; m private.game_players; g private.game_catalog;
  v text:=trim(p_value); n int; target private.game_players; parts jsonb; msg text; win boolean; timed_out boolean;
begin
  select * into r from private.game_rooms where code=p_code and expires>now() for update;
  select * into m from private.game_players where code=p_code and player=me;
  if r.code is null or m.player is null then raise exception 'Join the room to play.'; end if;
  select * into g from private.game_catalog where game=r.game;
  if p_revision is distinct from r.revision then raise exception 'The round changed. Check the latest turn.'; end if;
  if p_action in ('start','next','lobby','end','reveal') and me<>r.host_id then raise exception 'Only the host can do that.'; end if;
  select count(*) into n from private.game_players where code=p_code;
  if p_action='host' then
    if exists(select from private.game_players where code=p_code and player=r.host_id and seen_at>clock_timestamp()-interval '60 seconds') then raise exception 'The host is still here.'; end if;
    update private.game_rooms set host_id=me,revision=revision+1 where code=p_code;
  elsif p_action='leave' then
    delete from private.game_players where code=p_code and player=me;
    if n=1 then delete from private.game_rooms where code=p_code;
    else
      if me=r.host_id then update private.game_rooms set host_id=(select player from private.game_players where code=p_code order by (seen_at>clock_timestamp()-interval '60 seconds') desc,seat limit 1) where code=p_code; end if;
      if r.phase not in ('lobby','finished') then perform private.game_result(p_code,m.name||' left. Reopen the lobby to start with this group.',true); end if;
    end if;
    return null;
  elsif p_action='lobby' and r.phase='finished' then
    update private.game_players set alive=true,reply=null,secret=null,insight=null,score=0,partner=null where code=p_code;
    update private.game_rooms set phase='lobby',round_no=0,result='',history='{}',card='{}',actor=null,revision=revision+1 where code=p_code;
  elsif p_action='end' and r.phase not in ('finished','lobby') then
    perform private.game_result(p_code,case when g.mode='story' then array_to_string(r.history,E'\n') else 'Game ended by the host.' end,true);
  elsif p_action='start' and r.phase='lobby' then
    if n<g.minimum then raise exception 'This game needs at least % players.',g.minimum; end if;
    perform private.game_round_open(p_code);
  elsif p_action='next' and r.phase='result' then
    if g.mode='pairs' and r.round_no>=n-1+mod(n,2) then perform private.game_result(p_code,'Everyone has met every partner.',true);
    else perform private.game_round_open(p_code); end if;
  elsif r.phase in ('play','day','night','write') then
    timed_out:=r.deadline is not null and clock_timestamp()>=r.deadline;
    if p_action='message' and m.alive and not timed_out and g.mode<>'story' and r.phase<>'night' then
      if v='' or length(v)>240 then raise exception 'Use 1–240 characters.'; end if;
      if g.mode='pairs' and m.partner is null then raise exception 'You have a bye this round.'; end if;
      if exists(select from private.game_lines where code=p_code and player=me and sent_at>clock_timestamp()-interval '1 second') then raise exception 'Give it a second.'; end if;
      insert into private.game_lines(code,round_no,player,recipient,name,body) values(p_code,r.round_no,me,case when g.mode='pairs' then m.partner end,m.name,v);
    elsif p_action='timeout' or timed_out then
      if not timed_out then raise exception 'The timer is still running.'; end if;
      if g.mode='word' then
        update private.game_players set alive=false where code=p_code and player=r.actor returning name into msg;
        select count(*)=1 into win from private.game_players where code=p_code and alive;
        perform private.game_result(p_code,case when win then (select name from private.game_players where code=p_code and alive)||' wins!' else msg||' ran out of time.' end,win);
      else perform private.game_result(p_code,'Time is up.'||coalesce(' Answer: '||(r.card->>'a'),'')); end if;
    elsif p_action='reveal' and g.mode in ('guess','clue','head','turn','pairs') then
      perform private.game_result(p_code,coalesce('Answer: '||(r.card->>'a'),'Round completed.'));
    elsif p_action='respond' and m.alive then
      if v='' or length(v)>300 then raise exception 'Use 1–300 characters.'; end if;
      if g.mode in ('guess','clue','head') then
        if (g.mode='clue' and r.actor=me) or (g.mode='head' and r.actor<>me) then raise exception 'Give a clue to the guesser.'; end if;
        if regexp_replace(lower(v),'[^[:alnum:]]','','g')=regexp_replace(lower(r.card->>'a'),'[^[:alnum:]]','','g') then
          update private.game_players set score=score+1 where code=p_code and player=me;
          win:=g.game='trivia' and m.score+1>=7;
          perform private.game_result(p_code,m.name||' got it! '||(r.card->>'a')||case when win then '. Seven points wins the game!' else '' end,win);
        else raise exception 'Try another guess.'; end if;
      elsif g.mode in ('turn','story','word','song') then
        if r.actor<>me then raise exception 'Wait for your turn.'; end if;
        if g.mode='story' then
          update private.game_rooms set history=array_append(case when r.round_no=1 then array[r.card->>'q'] else history end,v) where code=p_code returning history into r.history;
          win:=r.round_no>=n;
          perform private.game_result(p_code,case when win then array_to_string(r.history,E'\n') else 'Line added. Next writer sees the last line.' end,win);
        elsif g.mode in ('word','song') then
          msg:=lower(trim(v));
          if msg !~ '^[a-z]' or (g.mode='word' and msg !~ '^[a-z]+$') then raise exception 'Use a word or title starting with A–Z.'; end if;
          if msg=any(r.history) then raise exception 'Already played. Try another.'; end if;
          if g.mode='song' and left(msg,1)<>lower(r.card->>'q') or g.mode='word' and cardinality(r.history)>0 and left(msg,1)<>right(r.history[cardinality(r.history)],1) then raise exception 'Use the required starting letter.'; end if;
          update private.game_rooms set history=array_append(history,msg) where code=p_code;
          update private.game_players set score=score+1 where code=p_code and player=me;
          perform private.game_result(p_code,m.name||': '||v);
        else perform private.game_result(p_code,m.name||': '||v); end if;
      elsif g.mode='truths' and r.phase='write' then
        if r.actor<>me then raise exception 'Wait for the storyteller.'; end if;
        parts:=v::jsonb;
        if jsonb_typeof(parts->'options') is distinct from 'array' or jsonb_array_length(parts->'options')<>3
          or coalesce(parts->>'lie','') not in ('1','2','3') or exists(select from jsonb_array_elements_text(parts->'options') x where nullif(trim(x),'') is null) then raise exception 'Enter three statements and choose the lie.'; end if;
        update private.game_rooms set card=jsonb_build_object('options',parts->'options','lie',parts->>'lie','q','Which statement is the lie?'),phase='play',revision=revision+1 where code=p_code;
      elsif g.mode in ('truths','poll','table','vote','undercover','mafia') then
        if m.reply is not null then raise exception 'Your response is already in.'; end if;
        if g.mode in ('vote','undercover','mafia') then
          select * into target from private.game_players where code=p_code and player::text=v and alive;
          if target.player is null or (g.mode in ('undercover','mafia') and target.player=me and not (r.phase='night' and m.secret='Doctor')) then raise exception 'Choose another active player.'; end if;
          if r.phase='night' and m.secret='Town' then raise exception 'Wait for daylight.'; end if;
        elsif g.mode='truths' and (r.actor=me or v not in ('1','2','3')) then raise exception 'Choose a statement on another player’s turn.';
        elsif g.mode='poll' and not ((r.card->'options') ? v) then raise exception 'Choose one of the options.'; end if;
        update private.game_players set reply=v where code=p_code and player=me;
        if not exists(select from private.game_players where code=p_code and alive and reply is null
          and (g.mode<>'truths' or player<>r.actor) and (r.phase<>'night' or secret<>'Town')) then perform private.game_count_votes(p_code); end if;
      else raise exception 'Use the room conversation for this round.'; end if;
    else raise exception 'This action is unavailable.'; end if;
  else raise exception 'This action is unavailable.'; end if;
  return public.game_room_view(p_code);
end $$;
revoke all on function private.game_result(text,text,boolean), private.game_round_open(text), private.game_count_votes(text) from public,anon,authenticated;
revoke all on function public.game_room_enter(text,text,uuid),public.game_room_list(),public.game_room_view(text),public.game_room_act(text,text,int,text) from public,anon;
grant execute on function public.game_room_enter(text,text,uuid),public.game_room_list(),public.game_room_view(text),public.game_room_act(text,text,int,text) to authenticated;

-- Only Quick match rooms take strangers. A shared friend code stays invite-only.
alter table private.game_rooms add column matchmaking boolean not null default false;
create function public.game_quick_match(p_game text,p_request uuid) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.current_user_id(); found_code text;
begin
  if me is null then raise exception 'Log in to play.'; end if;
  perform pg_advisory_xact_lock(hashtext('match:'||p_game));
  select r.code into found_code from private.game_rooms r join private.game_players p using(code)
    where p.player=me and r.game=p_game and r.matchmaking and r.phase='lobby' and r.expires>now() limit 1;
  if found then return found_code; end if;
  select r.code into found_code from private.game_rooms r where r.game=p_game and r.matchmaking
    and r.phase='lobby' and r.expires>now() and exists(select from private.game_players h where h.code=r.code and h.player=r.host_id and h.seen_at>now()-interval '60 seconds') and (select count(*) from private.game_players p where p.code=r.code)<30
    order by r.expires limit 1 for update;
  if found then return public.game_room_enter(found_code,null,null); end if;
  found_code:=public.game_room_enter(null,p_game,p_request);
  update private.game_rooms set matchmaking=true where code=found_code and creator=me;
  return found_code;
end $$;
revoke all on function public.game_quick_match(text,uuid) from public,anon;
grant execute on function public.game_quick_match(text,uuid) to authenticated;

-- Realtime broadcasts a change counter only. Each phone fetches its own projection.
create table public.game_room_updates (
  code text primary key references private.game_rooms on delete cascade,
  tick bigint not null default 1
);
alter table public.game_room_updates enable row level security;
revoke all on public.game_room_updates from public,anon,authenticated;
grant select on public.game_room_updates to authenticated;
create function private.in_game_room(p_code text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from private.game_players p join private.game_rooms r using(code)
   where p.code=p_code and p.player=private.current_user_id() and r.expires>now())
$$;
revoke all on function private.in_game_room(text) from public,anon;
grant execute on function private.in_game_room(text) to authenticated;
create policy read_own_game_updates on public.game_room_updates for select to authenticated using(private.in_game_room(code));
create function private.signal_game_room() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.game_room_updates(code) values(new.code)
  on conflict(code) do update set tick=public.game_room_updates.tick+1;
  return null;
end $$;
revoke all on function private.signal_game_room() from public,anon,authenticated;
create trigger game_stage_changed after update of revision,host_id on private.game_rooms for each row execute function private.signal_game_room();
create trigger game_player_joined after insert on private.game_players for each row execute function private.signal_game_room();
create trigger game_message_sent after insert on private.game_lines for each row execute function private.signal_game_room();
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.game_room_updates;
  end if;
end $$;
