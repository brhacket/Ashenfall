# **ASHENFALL**
### **Master Game Design Document (v1.0)**
**Studio:** 3AM Studios  
**Genre:** 2.5D Pop-Up Book Action-Adventure / Puzzle-Platformer  
**Target Length:** 3–4 Hours (6 Chapters)  
**Narrative Style:** 100% Wordless (Pure Visual & Mechanical Storytelling)  
**Target Tone:** Handcrafted Picture Book — Cozy, Adventurous, Scary, Epic, Heartbreaking, Cathartic  

---

## **1. High Concept & Vision**

**Elevator Pitch:**  
*Ashenfall* is a wordless, 2.5D pop-up book action-adventure about a tiny, brave knight and his fragile paper companion journeying across a handcrafted storybook kingdom as a mysterious rain of embers begins burning the world from its edges inward. Together, they fold bridges, build shelters, battle towering paper-craft monsters, and protect each other through wonder, terror, and heartbreak.

**The Core Fantasy — "The Child Hero":**  
You are not an invincible warrior. You are a small boy in slightly oversized blue armor with a red cape, a round shield, and a short sword, standing up to a world much bigger and scarier than you. Victory feels triumphant *because* you are small, fragile, and brave anyway.

---

## **2. Five Non-Negotiable Design Pillars**

1. **Show, Never Tell (Zero Text):** No dialogue boxes, no narration, no text tutorials, no lore dumps. Every emotion, rule, and story beat is communicated through character animation, body language, sound, music, framing, and gameplay.
2. **A Living, Hand-Tailored Pop-Up Book:** Every frame must look like a physical children’s book brought to life—not just 3D models, but custom paper/print shaders, distinct artistic mediums per chapter, and hand-drawn 2D overlay animations.
3. **Real Game, Real Stakes:** Clear win and lose states. Tight, tactile combat, shielding, traversal, cooperative puzzles, and memorable bosses. You must earn every triumph.
4. **We Build & Survive Together:** The player invests care and effort into the world and their companion—folding structures, mending torn land, and shielding each other—so that when danger strikes, the player feels genuine protectiveness and empathy.
5. **The Full Emotional Spectrum:** The game moves deliberately through high peaks and deep valleys—cozy joy, childhood play, eerie dread, heroic triumph, devastating grief, and quiet hope.

---

## **3. Characters & Nonverbal Empathy Design**

### **A. The Little Knight (Player Character)**
*Visuals:* Chibi boy in painted blue armor, tattered red cape, round blue-and-gold shield carried on his back, small silver sword.

**How we make the player love *him* without a single word:**
* **Micro-Animations:** His helmet slightly tips forward when he runs too fast; he shakes ash off his shoulders like a wet puppy; he nervously clutches his shield when entering a dark room; he puffs out his chest and pumps his tiny sword in the air after solving a puzzle.
* **Visible Wear Across the Journey:** His appearance reflects what you’ve survived together. By Chapter 5, his armor is soot-smudged, his shield carries a visible crack, and his red cape is singed at the hem.
* **Expressive Eyes & Posture:** Even with a helmet, posture tells everything—bouncy strides when happy, hunched shoulders in storms, stumbling fatigue after tragedy.

### **B. The Companion — *Working Name: Patch* (AI Partner)**
*Visuals:* A small, hand-folded **Origami Fox-Cub** (or Paper Pup—final species at GD’s discretion) made of cream-and-gold paper with oversized floppy ears, stitched button eyes, and a tiny red-thread scarf tying them visually to the Knight.

**Why Patch matters mechanically AND emotionally:**
* **Always Useful, Never Annoying:** Patch can squeeze through narrow paper folds, fetch distant tabs, sniff out hidden scraps, hold down pressure levers, and bark/chirp to warn of lurking enemies.
* **The Comfort Mechanic:** Pressing the **Interact/Call** button while standing next to Patch makes the Knight kneel and hug/pat them. No stat buff needed—just a warm animation, a gentle chime, and a subtle brightening of the paper grain. Players will do it constantly, forging real attachment.

### **C. Supporting Cast & Antagonists**
* **The Paper Folk:** Expressive, toy-like villagers (folded woodcutters, wooden-block builders, and a gentle **Old Paper Tinkerer** who helps you craft your first contraption in Chapter 1 and becomes an anchor of warmth).
* **The Ashenfall (Enemies):** Paper-craft nightmares born from soot and fire:
  * *Ember Moths:* Fast, swarming sparks that ignite dry paper terrain.
  * *Soot Hounds:* Jagged black-charcoal origami beasts that lunge in packs.
  * *Scissor-Crows:* Towering, sharp-beaked paper birds that snip bridges and swoop from the sky.
  * *Cinder Golems:* Heavy, glowing-core cardboard brutes that force the player to dodge, flank, and parry rather than button-mash.

---

## **4. Core Gameplay Mechanics (Win & Lose Systems)**

### **Perspective & Movement**
* **2.5D Diorama Space:** Players move freely in shallow 3D storybook paths (left/right + foreground/background depth), while a curated, hand-directed storybook camera shifts smoothly between side-scrolling platforming, cozy town exploration, and wide epic boss framing.
* **Pop-Up Unfolding:** The existing engine signature stays central—as you advance, flat ink backgrounds rise and unfold into playable paper architecture. Later, enemies and hazards can forcibly *fold* structures flat, creating dynamic platforming challenges.

### **The Player Kit**
| Action | Function | Game Feel & Dual Purpose |
| :--- | :--- | :--- |
| **Move / Jump / Roll** | Navigate 2.5D folds, gap-jumps, dodge attacks. | Snappy, slightly weighty armor clink; forgiving ledge-grabbing. |
| **Sword (Attack / Cut / Parry)** | 3-hit combo, cut tangled ink-vines, sever paper ropes, time a strike to parry glowing enemy blows. | Crisp hit-stop (2–3 frames), hand-drawn slash arcs, confetti/soot burst on impact. |
| **Shield (Block / Brace / Shelter)** | Hold to block front attacks & falling embers. Hold *Down + Shield* to crouch and **shelter Patch** underneath you. Can also be held flat as a **boost platform** for Patch to jump higher. | Shield glows orange if you hold it too long against fire—forces timing and movement rather than passive blocking. |
| **Team Command (1 Button)** | Context-sensitive call to Patch: *Follow*, *Boost*, *Hold Tab*, *Pull Together*, or *Comfort/Hug* when close. | Zero menu friction. Patch automatically reads context and animates enthusiastically. |
| **Fold & Mend (Build Together)** | At torn landmarks or build-points, spend collected **Paper Scraps** & **Gold Thread** while holding the action button *with Patch* to physically fold new bridges, catapults, windmills, lanterns, and camp shelters. | Both characters visibly work together (pushing folds, pinning corners, tying thread) with tactile cardstock audio. |

### **Win & Lose Conditions**
* **Diegetic Health (Zero Text HUD):** The Knight has **4 Paper Hearts** represented by crisp red origami seals floating subtly in the top corner (or stitched onto a small paper bookmark ribbon that only slides in during danger). Taking damage visibly rips a seal with a paper-tear sound and sparks a brief hand-drawn red-ink flash.
* **Healing:** Resting at **Folded Campfires** you build together, or eating warm **Paper Berries** Patch digs up.
* **Companion Peril (Lose Condition #2):** In combat and storms, enemies can corner or pin Patch (triggering an urgent whimper + hand-drawn warning icon). You must rush over to break them free or shield them.
* **Fail State:** If all Paper Hearts tear—or Patch is overwhelmed—the current screen **folds flat and flips backward one page** with a heavy *thump*, respawning you instantly at the last **Ribbon Bookmark** (generous checkpoints every 2–3 minutes so challenges feel tense, never tedious).
* **Win State:** Clear each chapter’s cooperative build-project, survive its set-pieces, and overcome its climax encounter to turn the giant physical **Chapter Page** forward.

---

## **5. Six-Chapter Structure & Emotional Arc (3–4 Hours)**

| Ch. | Title & Duration | Visual / Shader Style | Emotion | Core Challenge & "Build Together" | Climax / Set-Piece |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **The Sunlit Margin** *(~30 min)* | Warm pastel Risograph print, toy blocks, cottages (matches existing build). | **Peaceful, Playful, Warm** | Wordless onboarding via play. Meet Patch. Help villagers build a **Festival Bridge** together. | Sky darkens; playful "snow" turns into embers burning a cottage. First Soot-Hound fight. Depart through the stone arch. |
| **2** | **Windmill Plains** *(~35 min)* | Breezy watercolor washes, tall paper grass, shifting sunlit clouds. | **Adventurous, Curious, Tense** | Paper wind-gliding folds, cooperative lever puzzles, multi-enemy combat. Build & raise a **Great Paper Windmill** to blow away creeping smoke. | **Boss 1: The Scissor-Beak Crow** — Swoops to snip your platforms; you must parry its beak and fold traps with Patch. |
| **3** | **The Inkwell Gorge** *(~40 min)* | Deep indigo ink-wash, wet warped paper, heavy drawn rain streaks. | **Scared, Vulnerable, Grieving** | Dark stealth & navigation. Carry a fragile paper lantern together; crouch under your shield during black ink-squalls. Repair a collapsed **Paper Viaduct** with the Old Tinkerer. | **First Tragedy:** A giant Cinder-Flood collapses the gorge. The kind Old Tinkerer holds the giant folding gate open so the Boy and Patch escape—and is swept away as the page folds shut. |
| **4** | **The Starlight Cathedral** *(~40 min)* | Towering pop-up spires, luminous stained-glass cellophane, **Gold-Leaf** shader accents. | **Awe, Heroic, Epic!** | Vertical pop-up climbing, light-reflection paper puzzles, exhilarating high-speed platforming. Reassemble the **Great Bell Tower** together. | **Boss 2: The Cinder Stag** — Massive, majestic flaming origami beast. Epic child-hero battle ringing the bell to banish the storm. **Emotional Peak — Triumph!** |
| **5** | **The Ashtray** *(~45 min)* | Desaturated charcoal & soot, scorched curled cardboard, blinding grey ashfall. | **Dread, Desperation, Heartbreak** | *Location:* A colossal sunken circular basin ringed by three notched cliffs—the graveyard of burned, ruined pages. Brutal ash-storms; enemies ambush relentlessly. | **The Devastation:** An overwhelming ambush shatters the Knight’s shield-arm momentum; **Patch leaps in front of the lethal blaze**, saving the Boy but getting severely scorched and torn. **Gameplay Shift:** For the second half of the chapter, Patch cannot run or jump. You must **carry/escort wounded Patch** slowly through the storm, shielding them step-by-step and building a desperate makeshift shelter together when they collapse. |
| **6** | **The Last Page** *(~35 min)* | Stark black-and-white scorched paper pierced by blinding ember-orange -> blooms into fresh cream paper & morning gold. | **Solemn Courage, Climax, Catharsis** | **The Defining Beat:** Inside the quiet shelter, the Knight removes his signature **Red Cape** and gently tucks wounded, shivering Patch inside it. Bare-shouldered, holding his cracked shield, he marches alone into the fire. | **Final Boss: The Heart of the Smolder** — Tests every combat, shield, parry, and folding skill. Victory extinguishes the fire. **Epilogue:** Limping back to the shelter, the Boy finds Patch weak but alive, repairs their burnt ear/side with glowing **Gold Thread** *(kintsugi)*, and together—scarred, slower, holding close—they step onto a newly unfolded, blooming white page. |

*(Designer Note on Ending: The default ending is **Bittersweet Survival**—the loss of innocence, permanent scars, and hard-won healing hit deepest for a storybook hero arc. During narrative sign-off, 3AM Studios can lock this or adjust the final beat if a purely tragic sacrifice is preferred.)*

---

## **6. Art Direction: Hand-Tailored Shaders & Overlay Animations**

Every visual layer must feel physically crafted by an illustrator, never "default 3D."

### **A. World & Shader Pipeline (Expanding Current Tech)**
* **Core Grounding:** Keep the established **RISO print texture + PRINT grounding + soft tilt-shift blur** as the game’s signature backbone.
* **Biome Shader Shifts:** Each chapter swaps a custom post-process & material preset so the world physically feels made of different art supplies:
  * *Ch. 1:* Warm risograph ink, creamy heavy cotton paper.
  * *Ch. 2:* Soft watercolor edge-bleed and fluttering paper-grain normals.
  * *Ch. 3:* Wet ink-wash bloom, shiny damp paper ripples, heavy charcoal shadows.
  * *Ch. 4:* Translucent colored cellophane light shafts, metallic gold-leaf specular highlights.
  * *Ch. 5 (The Ashtray):* Dry charcoal grain, curling burnt paper silhouettes, high-contrast soot vignette.
  * *Ch. 6:* Stark high-contrast ink vs. incandescent ember glow, transitioning seamlessly back to fresh sunlit sketchbook paper.

### **B. Hand-Drawn 2D Overlay Animations (The Secret Sauce)**
Layer authentic **frame-by-frame 2D artwork (animated at 8–12 fps)** over gameplay so the screen itself reacts emotionally like an animated picture book:
* **Emotional Screen Borders:**
  * *Peaceful:* Clean margins, occasional floating dandelion seeds or sunlit dust motes.
  * *Scared / Stealth:* Subtle, jittery hand-drawn charcoal scratch lines trembling around the screen corners.
  * *Epic / Bosses:* Dramatic painted storybook vignette framing + swirling gold-leaf or wind-ribbon strokes.
  * *Hurt / Danger:* Brief paper-rip overlay and soot smudges around screen edges.
* **World-Space Hand-Drawn FX:** Comic-book sword smears, curled paper dust clouds on footsteps, hand-drawn spark bursts on parries, and tiny wordless **Emote Bubbles** (pure simple drawings: a music note, a quivering heart, a tiny exclamation zigzag, a sleeping Z-cloud—no letters!).
* **Storybook Page Transitions:** Between chapters, the camera pulls back briefly to show the **physical double-page spread turning** in real time, revealing the next chapter’s painted horizon unfolding from flat ink.

---

## **7. Audio Direction (No Text = Sound Carries Half the Soul)**

* **100% Real Foley & Organic Recordings (No Synth Placeholders):**
  * Heavy cardstock unfolding, crisp paper tears, scissors snipping, dry leaves crumbling (ash), gentle wooden knocks, muted spoon/tin clinks for tiny knight armor.
* **Expressive Nonverbal Voices:**
  * Short, endearing human/instrument-inspired sounds—soft gasps, determined little battle-"hmph!"s for the Knight; soft chirps, yips, and heartbreaking little whimpers for Patch.
* **Dynamic Picture-Book Score:**
  * *Peace:* Toy piano, wooden flute, plucked acoustic strings.
  * *Adventure / Epic:* Swelling strings, snare drum march, warm brass ("child hero" anthem).
  * *Fear / Ashtray:* Bowed cello, hollow wind, crackling embers—and **deliberate total silence** right after devastating emotional beats.

---

## **8. Production Scope & Handoff Plan for the Game Designer**

To make a **3–4 hour** game realistic and ultra-polished for a lean indie studio (**3AM Studios**):
* **Asset Discipline:** Build **5 modular pop-up biome kits** (reusing smart fold-unit geometry with distinct chapter shaders and hand-painted textures).
* **Enemy Roster:** Keep it tight—**4 standard enemy types + 3 signature bosses** (Crow, Stag, Smolder) + 1 non-combat chase/escort sequence (Gorge & Ashtray). Every enemy should interact interestingly with *both* the Shield and Patch.
* **Zero UI Overhead:** No inventory screens, no skill trees, no quest logs, no dialogue localization costs. Put 100% of that budget into **character animation, combat feel, shaders, and level choreography**.

### **Immediate Next Steps for the Game Designer**
1. **Build the "Toybox Gym" (Week 1–2):** One flat test page to nail the feel of **Walk/Jump/Roll + Sword Combo/Parry + Shield Block/Shelter + Patch Follow/Boost/Hug** against 1 Soot-Hound and 1 Fold-Bridge puzzle. Do not build chapters until moving, fighting, and hugging Patch feel joyful on their own.
2. **Define the Visual Beat Sheet:** Sketch 1-page flowcharts for each of the 6 chapters detailing exact puzzle beats, build-together moments, and enemy introductions.
3. **Lock the 6 Shader Presets & Overlay Pack:** Create 1 small mood-test diorama per chapter to prove the artistic shift from *Sunlit Margin* to *The Ashtray*.
4. **Vertical Slice Target:** Complete **Chapter 1** end-to-end (playable in ~25–30 minutes, including the festival bridge build, first ember fall, and first Soot-Hound fight) as the studio's internal quality bar and public reveal demo.

---

If you'd like, I can next break out a **detailed Combat & Companion Mechanics Spec** (exact frame timings, enemy behaviors, and puzzle templates) or a **Chapter 1 Level Blueprint** to hand off alongside this GDD.
