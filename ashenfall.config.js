// Ashenfall vertical-slice tuning — EVERY gameplay distance lives here.
// Distances are metres from the burn-house centre to Bram (playerPos).
// Edit, reload, play: no code edits needed to retune the mechanic.
export const ASHENFALL_CONFIG = {
  burnHouse: { x: 4, z: -16 }, // the one house with the secret (src layout houseSpots)
  burn: {
    windowGlowDist: 13,  // inside this: window warms up (near)
    warningDist: 6.2,    // inside this: curling edges + embers + sound ducks (step back!)
    secretDist: 5.0,     // touching: faint lines only; clarity follows burn progress
    graceSec: 1.2,       // seconds of looking at the secret before burning starts
    burnDurationSec: 4.5,// staying inside secretDist this long burns it fully
    recoverRate: 0.25,   // progress/sec recovered by stepping back out of secretDist
    secretClearStart: 0.30, // burn progress where faint lines begin to resolve
    secretClearFull: 0.92,  // fully readable here, just before collapse at 1.0
    secretFaintOpacity: 0.38 // first-touch blurred/faint layer strength
  },
  gym: { // Toybox Gym test page around the torn gorge east of spawn (all metres)
    gorgeX0: 17.4, gorgeX1: 18.8, bridgeZ: 34, bridgeLaneHalf: 1.4,
    buildPoint: { x: 16.1, z: 34 }, scrapsNeeded: 3, buildTimeSec: 1.2,
    bookmarkWest: { x: 3.5, z: 30 }, bookmarkEast: { x: 21, z: 36.5 },
    scraps: [
      { x: 5, z: 28, high: 0 }, { x: 8, z: 33, high: 0 }, { x: 12, z: 29, high: 0 },
      { x: 24.5, z: 31.5, high: 1.15 } // high scrap: needs a Patch boost jump to reach
    ],
    berry: { x: 26, z: 31.5 }, houndHome: { x: 24, z: 34.5 }
  },
  player: {
    maxHearts: 4, walkSpeed: 5.2, runSpeed: 9,
    jumpVel: 5.4, boostVel: 8.4, gravity: 14,
    rollSpeed: 10.5, rollDurSec: 0.45, rollCooldownSec: 0.55,
    attackCooldownSec: 0.38, attackDurSec: 0.28, attackRange: 2.3, parryWindowSec: 0.22,
    hurtInvulnSec: 1.2
  },
  patch: {
    followSpeed: 6.5, teleportDist: 16, hugRadius: 1.9, sitIdleSec: 5,
    warmRate: 7, // visual only; hug feel is animation + hearts + chime
    hugDurSec: 0.9
  },
  hound: {
    hp: 3, speed: 3.6, turnRate: 5, attackRange: 1.8, hitDist: 1.05,
    windupSec: 0.45, lungeSpeed: 8.5, lungeDurSec: 0.28, recoverSec: 0.7,
    staggerSec: 0.9, pinGraceSec: 2.5, leashRadius: 11, respawnSec: 12
  },
  audio: {
    masterNormal: 0.6,
    masterDucked: 0.22,  // during warning/burn: the world goes quiet
    burnLoop: '/audio/house-burn-loop.wav', // recorded file: public/audio/house-burn-loop.wav (missing = silent + warning)
    burnLoopVolume: 0.9,
    // GDD: 100% recorded foley, no synth placeholders. Drop files in public/audio/;
    // any missing file stays silent and logs exactly one console warning.
    files: {
      paperRustle: '/audio/paper-rustle.wav',
      swordSwing: '/audio/sword-swing.wav',
      swordHit: '/audio/sword-hit.wav',
      shieldBlock: '/audio/shield-block.wav',
      shieldParry: '/audio/shield-parry.wav',
      paperTear: '/audio/paper-tear.wav',
      pageTurn: '/audio/page-turn.wav',
      foldBuild: '/audio/fold-build.wav',
      comfortChime: '/audio/comfort-chime.wav',
      patchYip: '/audio/patch-yip.wav',
      patchWhimper: '/audio/patch-whimper.wav',
      houndGrowl: '/audio/hound-growl.wav',
      crowCaw: '/audio/crow-caw.wav',
      pageSlam: '/audio/page-slam.wav' // R34 HOLD THE PAGE: WHUMP on release
    }
  },
  pageTest: { // HOLD THE PAGE grey-box test page (SW corner): one ribbon, two houses, one crow, one shield
    x0: -35, x1: -15, z0: 29, z1: 41, zc: 35,
    ribbon: { x: -34.2, z: 35 }, arch: { x: -25, z: 38.6 }, grabRadius: 2.0,
    maxTiltRad: 0.10, crankRate: 0.38, fallRate: 3.2,
    shelterAngle: 0.22, crushAngle: 0.35, plankY: 2.35,
    crowHp: 2, crowSpeed: 11, crowRespawnSec: 8
  },
  ashFlakes: { count: 240, fallSpeed: 0.5, box: 45, height: 16 }
};
