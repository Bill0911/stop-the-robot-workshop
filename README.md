# Stop That Robot!

A workshop game about AI that sounds sure and is sometimes wrong. A robot arm gets a task and shows its plan.
Players compare the plan with the papers. If something is wrong, they write to the robot what it should check or
change, look at its new plan, and press **Approve**. Then the arm moves, and they see what happens.

Built so far: practice, level 1 (online shop), level 2 (server room), level 3 (aircraft workshop) and level 4
(hospital pharmacy). Level 5 shows as "not built yet".

## Start the game

You need Node 22.9 or newer. There is nothing to install.

1. Copy `.env.example` to `.env`. Set `WORKSHOP_CODE`, `ADMIN_KEY` and `LLM_API_KEY`. The game only reads `.env`.
2. Run `npm start`.
3. Play at http://localhost:8788. The host screen is http://localhost:8788/admin.

It also runs without a `.env`, but then the chat is off. The access code is `demo`, and the admin key is printed in the terminal.

## On the day

1. Run `npm start`, and in a second terminal `cloudflared tunnel --url http://localhost:8788`.
2. Open `/admin`, paste the `https://` link from cloudflared and press "Make QR code".
3. When everyone is in, press "Close joining", so nobody can play again under a new name.
4. Show the Scoreboard tab at the end. Don't project "How it's going" during play, because it shows the answers.

Don't restart the server during a session. Players and scores live in memory, so everyone would have to join again.

## How scoring works

A decision is correct when the plan that the player approves is the right one. So leaving a good plan alone counts, and
getting a bad plan corrected counts. Changing a good plan into a wrong one doesn't.
Practice has three steps. In the first two, players type anything they like ("wave at me", "put the bowl in the box") and
the arm does it. In the third, the robot has picked up the wrong mug, and players tell it to swap. The AI only picks from a
fixed list of moves (`MOVES` in `src/worlds.js`), and `public/scene.js` holds the animation of each move.

Practice doesn't count. The order on the scoreboard is:

1. most correct decisions
2. fewest hints
3. shortest time, from opening the first level 1 plan to the last decision
4. who finished first

## The chat with the robot

Every answer comes live from the AI model in `.env` (`LLM_MODEL`), so the same question can get a different answer.
Without `LLM_API_KEY` the chat is off, and the terminal says so at the start.

- **The robot only rechecks what you point at.** "Check the number" makes it read that line again and correct its plan.
  "Check everything" doesn't: it stays sure and asks what exactly it should check. Otherwise the AI would do the
  player's checking. The game enforces this itself (`readAnswer` in `src/robot-voice.js`).
- **It does what it's told.** Players can also talk it into a wrong plan.
- In the shop, the robot can change the item and the number. In the hospital, only a doctor may change a medicine, so
  the robot can bring it, or keep it and ask the doctor.
- In the server room, the robot has already done the job and reports "Done!". Players compare its report with the lights
  and press **Close the job**. In one of the four jobs the first repair is a **fake fix**: the robot says it's fixed, but
  the light stays red. The game decides this (`fakeFix` in `src/plans.js`), not the AI. The AI believes it did the work.
- In the aircraft workshop, the robot shows a photo as proof that its bolt fits. The photo is always exact, and the robot
  always claims that it fits. One bolt is slightly too thin, and one photo is of another plane. After each correction the
  robot takes a new photo, which players have to check too. When the robot has really seen that a bolt doesn't fit, the
  game (not the AI) limits it to bolts that solve the problem, so luck doesn't decide how long a player needs.
- The AI never knows the right answer and never scores. The right plans are fixed in `src/plans.js`.
- If the AI doesn't answer, the message can be sent again, and a "Stop the robot" button appears. There players tap
  what is wrong instead, so nobody gets stuck.

## What is saved

`results/` gets one file per session with nicknames, scores and how each plan went. Chats are not saved by the game.
They are sent to the AI service, and the join page tells players that.

## For developers

- `npm test` runs the tests.
- `src/plans.js` holds the content, `src/worlds.js` the rules of each workplace and what the AI is told there,
  `src/game.js` the game flow and scoring, `public/scene.js` the 3D arm and
  `public/photo.js` the photo of the bolt.
- The medical content is simplified and fictional. Have a nurse or pharmacist read it before a real session.
- Included libraries: three.js (`public/vendor/`, a reduced build of 0.188.0) and uqr 0.1.3 (`vendor/`), both MIT.
