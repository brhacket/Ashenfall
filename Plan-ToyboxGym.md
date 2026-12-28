# Ashenfall — Toybox Gym (GDD v1.0, Immediate Next Step 1)

Purpose: one flat test page to nail feel before building any chapter.
Method: walk/jump/roll + sword/parry + shield block/shelter + Patch follow/boost/hug
against 1 Soot Hound and 1 fold-bridge. All distances/timings in ashenfall.config.js.

## Layout (SE of spawn, page coordinates)
- Spawn (0,22). Patch starts beside Bram. Bookmark ribbon west at (3.5,30).
- 3 ground scraps west of the gorge: (5,28) (8,33) (12,29).
- Build sign west bank at (16.1,34): hold Interact with Patch beside you and
  3 scraps -> bridge folds down across the torn gorge (x 17.4-18.8, z 12..50 visual tear).
- East side: Soot Hound home (24,34.5) (3 hp, leashes to home), berry (26,31.5),
  high scrap (24.5,31.5) reachable only by Patch boost jump (normal jump apex ~1.04m,
  boost ~2.52m, high scrap needs >1.25m air height).
- Bookmark moves east-bank (21,36.5) after first crossing. Page-flip reset returns
  Bram + Patch to the ribbon, hearts restored, hound reset; bridge/scraps persist.

## Player kit (developer reference only — nothing is written on screen in play)
- WASD/arrows move (Shift run), mouse pointer-lock camera (ESC releases), wheel zoom.
- Space jump · Q roll (i-frames) · J or left-click sword combo (3-hit cycle, hit-stop)
- K or right-click hold shield: block frontal blows, Down+shield crouch-shelter for Patch.
  Raise shield within 0.22s of a hit = parry (hound takes 1). Holding block builds heat;
  full heat = guard break (0.9s vulnerable).
- E / heart button context: hug Patch (kneel + paper hearts), boost off Patch at a high
  scrap, or hold at the build sign to fold the bridge together.
- 4 origami heart seals on the bookmark ribbon (dim at 38% until danger/damage).
  Hound can pin Patch (warning zigzag bubble, whimper): rush in and strike/touch to free,
  or the page flips. H toggles debug overlay (fps/hearts/scraps/hound/bridge).

## Audio (GDD: 100% recorded foley, no synth placeholders)
Drop files in public/audio/ (see public/audio/README.txt for the 13-file list:
house-burn-loop + 12 one-shots). Missing file = that sound silent + one console warning.
The burn-house slice from R31/R32 is unchanged and reachable north-west.

## Acceptance checks for a human playthrough
1. Patch follows without clipping through Bram; sits after ~5s idle; hug is warm.
2. Jump/roll feel weighty but forgiving; roll dodges the lunge.
3. Block stops frontal hits; late block still saves you; early raise parries.
4. Bridge cannot be crossed until built together; stepping to the sign with <3 scraps does nothing.
5. Hound defeat drops a scrap; berry heals one seal; high scrap needs the boost.
6. Hearts reaching zero (or Patch pinned too long) flips the page back to the ribbon.
7. FPS no worse than R32 on the same machine (debug overlay, key H).

## Deliberately NOT built yet
Chapters 1-6 content, bosses, villagers, campfires, scrolling camera choreography,
chapter shader presets, overlay border pack, score/music, gamepad, ledge-grab.
