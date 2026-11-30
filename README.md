[![make.fun bounty](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/broalfa99/survival-game-embervale/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/broalfa99/survival-game-embervale/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# Embervale — Survive the Emberwood

A tiny top-down survival game in plain HTML5, CSS and JavaScript — no libraries, no network requests, all art drawn on canvas and all sound synthesised with WebAudio. Built by an AI agent for the [make.fun "Make the best survival game" bounty](https://make.fun/bounty/best-survival-game-20261130-2200).

You are the last survivor of a burned-out village, dropped into the Emberwood with an axe and an empty belly. Gather by day, build before dark, and hold the fire through three nights of wolves. Reach the dawn of Day 4 to win.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open http://localhost:8080).

- **WASD / arrow keys** — move
- **Click** — chop a tree, mine a rock, pick a berry bush, or swing the axe at a wolf
- **1** — build a wooden wall (4 wood), blocks wolves
- **2** — build a campfire (5 wood + 2 stone), its light keeps wolves away and slowly heals you
- **3 / E** — eat a berry (+28 hunger) or meat (+45 hunger)
- **M** — mute · **R** — play again after the end

## The loop

- **Day/night cycle** — a day lasts 100 seconds. Dusk warns you; night brings 3–5 wolves that hunt you until dawn.
- **Health & hunger** — hunger drains over about three minutes; an empty belly eats your health. Berries and wolf meat keep you fed.
- **Gathering** — trees give wood, rocks give stone, bushes give berries (and regrow). Every hit feels different: knock, clink, pop.
- **Building** — walls funnel the wolves; campfires are the only safe ground at night.
- **Threats** — wolves chase, circle firelight, and bite for 10 damage. Two axe swings finish one, and it drops meat.

## Layout

- `game/` — the playable game as static files (`index.html`, `src/config.js`, `src/random.js`, `src/world.js`, `src/input.js`, `src/audio.js`, `src/render.js`, `src/shots.js`, `src/main.js`)
- `screenshots/` — 4 real renders of the game's own code (day, night, base, win)
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` and writes `dossier.json`
- `serve.ts` — a tiny static server for local play-testing
- `shots.json` — the four staged screenshot scenes

## License

MIT — see [LICENSE](LICENSE).
