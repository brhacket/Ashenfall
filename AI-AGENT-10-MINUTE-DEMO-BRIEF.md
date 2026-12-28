# Copy-paste brief for the other AI agent

You are rebuilding/verifying a playable 10-minute Ashenfall demo in the Ashenfall repo you were given. Do NOT start from zero and do NOT invent a new art style. The current 3D pop-up-book build (popbook-demo.js) is the base. The file side-test.js is a FAILED experiment: never copy its dark orange sunset silhouette look.

## Goal
A single continuous, wordless, playable 10-minute route in the existing RISO pop-up-book world: spawn -> curious walk -> the burning-house secret -> build a bridge with Patch -> fight one Soot Hound -> crank the page against a crow -> loop through the arch. A player must be able to finish it start-to-finish with no errors and feel: cozy paper world, closeness has a price, build together, page-as-weapon.

## Hard rules (non-negotiable)
1. WORDLESS in play: no dialogue, no tutorial text, no prompts, no HUD text. Debug text only behind key H (hidden by default). Never use the d-word (d+ied) anywhere in code or UI.
2. VISUAL LOCK — the game looks like a warm RISO picture book: cream paper, teal + orange + gold print bands, soft fog, tilt-shift blur at screen edges, visible paper grain. Sky is stepped print bands (deep slate-teal top -> orange -> gold -> cream horizon), NEVER a dark orange sunset silhouette.
3. FLAT PAPER ONLY: planes/cards/points only. No Box/Cylinder/Sphere/Cone meshes. renderer.shadowMap.enabled=false. No cast shadows, no glow-blob shadows, no blue glow. Grounding = printed footprints (soft ellipse, blur) + hinge AO only.
4. Hero is the existing whelp puppet: tiny boy in oversized armour, dome helmet, big eyes, red cape, round shield baked on his back, silver sword with muted bronze boss. Use ONLY these assets, do not generate new hero art: gen-whelp-master.png (front idle), gen-whelp-frontwalk2.png, gen-whelp-side3.png, gen-whelp-sidewalk3.png, gen-whelp-back7.png, gen-whelp-backwalk7.png (walk frames 0-1 only). Back view: hands/sword hidden in FRONT, never drawn over the cape; shield never moves.
5. Patch is a cream/gold origami fox-cub with floppy ears, button eyes, red-thread scarf. He follows Bram everywhere.
6. AUDIO: recorded files only from public/audio/. NO synthesized fallback sounds. Missing file = that sound silent + exactly one console warning. Required files: house-burn-loop.wav, paper-rustle.wav, sword-swing.wav, sword-hit.wav, shield-block.wav, shield-parry.wav, paper-tear.wav, page-turn.wav, fold-build.wav, comfort-chime.wav, patch-yip.wav, patch-whimper.wav, hound-growl.wav, crow-caw.wav, page-slam.wav.
7. All gameplay distances/timings live in ashenfall.config.js. Tune there only; never hardcode new distances in JS.
8. Keep the existing locked look: PRINTED-SOFT ground default, RISO palette locked, PRINT grounding locked, paper shader (grain, cut-edge darkening, flutter, warm fresnel edge). Do not re-litigate these.

## Controls (implement exactly; show none of this in-game)
WASD/arrows move (camera-relative), Shift run, mouse pointer-lock look (click canvas to lock, ESC releases), wheel zoom. Space jump. Q roll (i-frames). J or left-click sword. K or right-hold shield (block; Down+shield = crouch-shelter Patch; tap shield near the page fold = jam/retrieve). E context: hug Patch / boost off Patch / hold at build sign / grab page ribbon. H debug overlay. B/C/T are developer-only keys, ignore them in the route.

## The 10-minute route (all systems already exist in the base build — assemble and verify, fix blockers only)
0:00-1:00 SPAWN (0,22) facing north (-z), Patch beside Bram at (1.2,23.5), ash flakes drifting. Walk north through the village: houses start as flat ink prints and hinge up as Bram approaches (fold drivers), ground is PRINTED-SOFT paper, edges of screen softly blurred.
1:00-3:00 THE BURN HOUSE at (4,-16) — the emotional core. At 13m its window warms. At 6.2m wordless warning: edges curl, embers rise, world audio ducks quiet. At <=5m (touching) ONLY faint blurred pencil lines appear on the facade (a father's drawing: small boy in a paper helmet, empty chair beside him). Stay close: 1.2s grace, then it burns over 4.5s and the drawing grows clear only as it burns, fully readable at 92% just before collapse. Step back out beyond 5m: drawing hides again and burn recovers at 0.25/s — stepping back saves it. Full burn = charred card folds flat + ash pile stays on the ground permanently this session. No shield interaction, no prompt, no text here.
3:00-5:00 BUILD THE BRIDGE (SE gym). Collect 3 paper scraps west of the gorge (5,28),(8,33),(12,29). At the build sign (16.1,34) HOLD E with Patch within 2.6m for 1.2s: 3 scraps are spent, both characters work, the bridge folds down across the torn gorge (x 17.4-18.8). Cross only in the lane z=34±1.4. Bookmark ribbon moves to the east bank.
5:00-7:00 SOOT HOUND FIGHT east side, home (24,34.5), 3 HP. Teach by doing: sword hits (hit-stop), frontal shield blocks, parry if shield raised <0.22s before a hit, roll through the lunge (Q). The hound may pin Patch (zigzag warning bubble + whimper): rush in and hit it free. Berry at (26,31.5) heals one heart. Hug Patch with E when close. Hearts (4 origami seals on the bookmark ribbon) tear when Bram is hurt; at zero the page flips and he respawns at the ribbon.
7:00-9:00 HOLD THE PAGE (SW test page x[-35,-15], z[29,41]). Ribbon crank at (-34.2,35): HOLD E to grab (Bram roots), W/S cranks the whole page tilt (houses fold up with it, roof plank meets at mid-lift, crates slide downhill when steep). Tap K to jam the shield in the fold: page stays up, Bram has NO shield. Release E = page slams flat. Patch (angle>22%) runs to the shelter arch (-25,38.6) himself — slam only when he is under it or he is flattened and the page flips. Giant crow dives at Bram: slam at >35% lift crushes it on the page; shieldless Bram must dodge/roll.
9:00-10:00 LOOP HOME. Walk north through the stone arch at (6,8) (cathedral plaza farther north as backdrop). Passing the burned house shows the permanent ash. Stepping through the arch does a gentle page-flip and restarts the loop at the ribbon.

## Build order (follow exactly)
1. git status. Start server: npx vite --config vite.demo.config.mjs (port 5174). Screenshot the SPAWN view. It MUST look like the warm RISO pop-up world. If it looks like a dark sunset silhouette, STOP: you have the wrong file/base — fix by using popbook-demo.js, never side-test.js.
2. Syntax: node --check popbook-demo.js. Config: node --input-type=module -e "import('./ashenfall.config.js').then(()=>console.log('ok'))".
3. Do not rewrite the engine. Verify each route beat above in order; implement only the smallest missing piece (grey/paper cards are fine for missing props). If a named asset file is missing, report it — never invent a new style or a new hero.
4. Check public/audio/ actually contains the 15 wav files listed. Missing ones are expected right now: leave them silent with one warning each. Do NOT synthesize replacements.
5. Playtest the full route with a timer. Fix blockers only (errors, stuck states, route impossible). Do not add new features, chapters, enemies, or text.
6. Measure FPS before/after any change (debug overlay H). Final FPS must be no worse than your starting baseline.

## Acceptance tests (all must pass; report each literally)
A. Server boots, browser console has no errors during the full route.
B. Spawn->burn house: glow at 13m, warning at 6.2m, faint-only secret at touch, clear at ~92% burn, step-back hides drawing + saves house, full burn leaves permanent ash.
C. Bridge needs 3 scraps + Patch + holding E; gorge cannot be crossed before.
D. Hound dies in 3 sword hits; frontal block prevents damage; early shield raise parries; Patch pin is rescuable; zero hearts = page flip to ribbon.
E. Page crank tilts page+houses together; shield-jam locks angle and disables block; slam crushes crow on-page but Patch under arch is safe, Patch unsheltered triggers a flip.
F. Route completable in ~10 minutes at walk/run speeds; no soft-locks.
G. No true-3D geometry, shadowMap still disabled, no d-word anywhere, clean screen by default (H shows debug).

## How you must report back
List: files changed; exact commands you ran and their results; each acceptance test A-G as PASS/FAIL with what you saw; FPS before/after; known remaining issues. If you did not actually play it in a browser, say "not visually verified" — never claim a playtest you did not do. Stop and ask instead of guessing whenever art style, hero appearance, or a missing file is involved.
