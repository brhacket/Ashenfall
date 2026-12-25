# ⚔️ ASHENFALL

A Souls-like action game in the browser, built with **Three.js** — playable on **PC and phone**.

> The Ash-Bound Knight holds the ruined cathedral. Fell him, or join the ash.

## Play

```bash
npm install
npm run dev     # development server (hot reload)
npm run build   # production build into dist/
npm run preview # serve the production build
```

Open the printed URL, click **BEGIN THE HUNT**, and play.

## The World

A moonlit ruined cathedral courtyard: procedural stone/cathedral geometry, stained-glass windows,
broken colonnades, guardian statues, dead trees, braziers, drifting ash, a flickering bonfire,
bloom post-processing, soft shadows, ACES tone mapping — every texture and model is generated
in code at boot (zero asset files).

## Souls-like systems

- **Stamina-based combat** — attacks, rolls, sprints and parries all drain stamina; manage it or get punished
- **Roll with i-frames** — roll *through* blows; a perfectly timed roll triggers slow-motion
- **Parry & riposte** — tap parry at the last instant to stagger even the boss, then strike for bonus damage
- **Lock-on camera** with strafing combat
- **Bonfire checkpoints** — rest to heal and refill your flask… but the fallen return
- **Bloodstain souls** — death drops all your souls where you fell; touch the stain to reclaim them
- **Boss fight** — *Malgorath, the Ash-Bound Knight*: combos, a ground-slam shockwave, a leaping attack,
  and a burning second phase below 50% HP
- **Journey system (NG+)** — fell him, then begin Journey II; he returns stronger
- Progress (souls, journey, boss) is saved in `localStorage`

## Controls

| Action | PC | Phone |
|---|---|---|
| Move | `W A S D` | Left-thumb joystick |
| Camera | Mouse (click to lock) · wheel zoom | Drag right side |
| Light attack | `LMB` (or `J`) | ⚔ ATTACK |
| Heavy attack | `RMB` (or `K`) | HEAVY |
| Roll | `SPACE` | ◎ ROLL |
| Parry | `F` | ✦ PARRY |
| Lock-on | `Q` | 🎯 LOCK |
| Flask (heal) | `R` | ⚗ FLASK |
| Sprint | `SHIFT` | Push joystick fully |
| Rest at bonfire | `E` near the fire | REST button |
| Pause | `P` / `ESC` | ❚❚ button |

Gamepads work too (left stick move, right stick camera, A roll · X attack · Y heavy ·
B flask · LB lock-on · RB parry).

## Graphics options

Pause menu (or title screen) — **High** (bloom, 2K shadows, high pixel ratio) or
**Low** (direct rendering, 1K shadows) for weaker devices. Sound can be toggled there as well;
all sound effects are synthesized live with WebAudio — no audio files.

## Tech

- Three.js (WebGL) · Vite · vanilla JavaScript — no runtime asset downloads besides fonts
- `src/main.js` — game logic, input, AI, camera · `src/world.js` — environment · `src/humanoid.js` — characters & procedural animation · `src/textures.js` — canvas-painted textures · `src/audio.js` — synthesized SFX
