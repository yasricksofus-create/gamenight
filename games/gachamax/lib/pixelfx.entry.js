// Gacha MAX: the pixelfx effects the game uses, bundled as one classic script (window.PIXELFX).
// Rebuild: clone github.com/patch-gg/pixelfx next to a copy of this file, then
//   esbuild pixelfx.entry.js --bundle --format=iife --minify --legal-comments=none --outfile=pixelfx.bundle.js
import { createFrame, clearFrame, createFx, composite } from "./pixelfx/src/core/index.js";
import * as holyPillar from "./pixelfx/src/fx/holy/holy-pillar.js";
import * as smite from "./pixelfx/src/fx/holy/smite.js";
import * as featherBurst from "./pixelfx/src/fx/holy/feather-burst.js";
import * as heal from "./pixelfx/src/fx/holy/heal.js";
import * as sunburst from "./pixelfx/src/fx/holy/sunburst.js";
import * as divineShield from "./pixelfx/src/fx/holy/divine-shield.js";
import * as eclipse from "./pixelfx/src/fx/shadow/eclipse.js";
import * as darkExplosion from "./pixelfx/src/fx/shadow/dark-explosion.js";
import * as curse from "./pixelfx/src/fx/shadow/curse.js";
import * as shadowTendrils from "./pixelfx/src/fx/shadow/shadow-tendrils.js";
import * as hexSigil from "./pixelfx/src/fx/shadow/hex-sigil.js";
import * as critHit from "./pixelfx/src/fx/impacts/crit-hit.js";
import * as hitSpark from "./pixelfx/src/fx/impacts/hit-spark.js";
import * as impactFrame from "./pixelfx/src/fx/impacts/impact-frame.js";
import * as shieldBlock from "./pixelfx/src/fx/impacts/shield-block.js";
import * as burning from "./pixelfx/src/fx/status/burning.js";
import * as poisoned from "./pixelfx/src/fx/status/poisoned.js";
import * as bleeding from "./pixelfx/src/fx/status/bleeding.js";
import * as frozen from "./pixelfx/src/fx/status/frozen.js";
import * as stunned from "./pixelfx/src/fx/status/stunned.js";
import * as cursed from "./pixelfx/src/fx/status/cursed.js";
import * as slowed from "./pixelfx/src/fx/status/slowed.js";
import * as rage from "./pixelfx/src/fx/status/rage.js";
import * as poof from "./pixelfx/src/fx/spawn/poof.js";
import * as soulRise from "./pixelfx/src/fx/spawn/soul-rise.js";
import * as summonRise from "./pixelfx/src/fx/spawn/summon-rise.js";
import * as zapHit from "./pixelfx/src/fx/lightning/zap-hit.js";
import * as iceShatter from "./pixelfx/src/fx/ice/ice-shatter.js";
import * as plasmaExplosion from "./pixelfx/src/fx/explosions/plasma-explosion.js";
import * as cartoonPow from "./pixelfx/src/fx/explosions/cartoon-pow.js";
import * as acidSplash from "./pixelfx/src/fx/nature/acid-splash.js";
import * as healingBloom from "./pixelfx/src/fx/nature/healing-bloom.js";
import * as manaBurst from "./pixelfx/src/fx/arcane/mana-burst.js";
import * as starFall from "./pixelfx/src/fx/arcane/star-fall.js";
const FX = { holyPillar, smite, featherBurst, heal, sunburst, divineShield, eclipse, darkExplosion, curse, shadowTendrils, hexSigil,
  critHit, hitSpark, impactFrame, shieldBlock, burning, poisoned, bleeding, frozen, stunned, cursed, slowed, rage, poof, soulRise, summonRise,
  zapHit, iceShatter, plasmaExplosion, cartoonPow, acidSplash, healingBloom, manaBurst, starFall };
window.PIXELFX = { createFrame, clearFrame, createFx, composite, FX };
