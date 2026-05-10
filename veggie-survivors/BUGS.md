# Veggie Survivors — Bug Report

## Status: All critical/medium bugs fixed ✅

All 9 original bugs have been resolved. Remaining items below are **polish enhancements** pulled from POLISH.md that improve gameplay, visuals, or quality of life. They are listed by priority for the next iteration.

---

## Remaining Items (Polish & Improvements)

### HIGH PRIORITY — Gameplay Balance

| # | Source | Issue | File | Priority |
|---|--------|-------|------|----------|
| A | POLISH #50 | **Garlic Shield infinite DPS** — damages every frame, not on cooldown. `_lastHitTime` tracks but `this.cooldown` is always the base value, so `_lastHitTime += stats.cooldown` skips the check entirely. Every tick fires damage. | weapons.js:177-212 | 🔴 High |
| B | POLISH #48 | **Enemy HP scaling too steep** — `1 + level * 0.3` means level-20 enemies have 7× base HP. Should be `1 + level * 0.1`. Speed/damage scaling also too aggressive. | enemy.js constructor | 🔴 High |
| C | — | **totalKills is not displayed** — `totalKills` is exported but never shown in the HUD. The UI shows `killsThisRun` (from contact damage kills) but totalKills from weapons is a dead value. | game.js, weapons.js | 🟡 Medium |

### MEDIUM PRIORITY — Visual & Game Feel

| # | Source | Issue | File | Priority |
|---|--------|-------|------|----------|
| D | POLISH #5 | **Boss (Crown) aura / visual dominance** — Crown boss should have pulsing golden aura, crown sparkle, and name tag. Currently just a bigger caterpillar. | enemy.js draw | 🟡 Medium |
| E | POLISH #27 | **Enemy knockback stun flash** — No visual feedback when enemies are knocked back. Add `stunFlash` property with 💫 indicator. | enemy.js update + draw | 🟡 Medium |
| F | POLISH #30 | **Damage number variety** — Floating text is identical each time. Add slight random offset (position jitter, size variation) to reduce visual clutter. | weapons.js spawnFloatingText | 🟡 Medium |
| G | POLISH #8 | **World ambient particles** — Ground is static checkerboard. Add subtle drifting particles (leaves, sparkles, dust) to make the world feel alive. | weapons.js + game.js drawGame | 🟡 Medium |
| H | POLISH #9 | **Projectile trail enhancement** — Trails could be more vibrant, color-coded by weapon type, with alpha tied to speed. | projectile.js draw | 🟢 Low |
| I | POLISH #10 | **Garlic shield visual upgrade** — Pulsing aura, garlic-flower particles orbiting, ring pulses with damage ticks. | weapons.js _garlicShieldHit + draw | 🟢 Low |
| J | POLISH #11 | **Onion swirl visual upgrade** — Concentric onion rings, spinning slash effect, flash on damage ticks. | weapons.js _onionSwirlHit + draw | 🟢 Low |
| K | POLISH #12 | **Spinach beam visual upgrade** — Spark particles at beam origin, particle puffs at beam tip hits. | weapons.js _fireSpinachBeam | 🟢 Low |
| L | POLISH #28 | **Player death animation** — Instant death is jarring. Add 0.5s tumbling/dead sprite animation. | game.js STATE_PLAYING death check | 🟡 Medium |

### LOW PRIORITY — UI / Quality of Life

| # | Source | Issue | File | Priority |
|---|--------|-------|------|----------|
| M | POLISH #15,40 | **Death count + high score (localStorage)** — Display total deaths and track high score in localStorage. | game.js drawUI, drawGameOver | 🟢 Low |
| N | POLISH #16 | **HP bar regen indicator** — Show green flash/icon when regenerating. | game.js drawUI | 🟢 Low |
| O | POLISH #21 | **Smooth HP bar transition** — HP bar fill should lerp, not jump instantly. | game.js drawUI | 🟢 Low |
| P | POLISH #41 | **High DPI canvas scaling** — Add devicePixelRatio support for retina displays. | game.js canvas setup | 🟢 Low |
| Q | POLISH #42 | **Touch controls for mobile** — No touch event handlers. | game.js input handling | 🟢 Low |
| R | POLISH #36-37 | **Menu polish** — Cycle environments, add clear PLAY button. | game.js drawMenu | 🟢 Low |
| S | POLISH #38-39 | **Level-up card hover effects** — Scale/glow on hover, pulsing golden border. | game.js drawLevelUpScreen | 🟢 Low |
| T | POLISH #19 | **Game over — death cause + time** — Display what killed you and time of death. | game.js drawGameOver | 🟢 Low |
| U | POLISH #45 | **Proximity warning ring** — Subtle ring around player that changes color based on enemy proximity. | game.js drawGame | 🟢 Low |

---

## Previously Fixed Bugs (Resolved ✅)

| # | Severity | Bug | Status |
|---|----------|-----|--------|
| 1 | **CRITICAL** | Duplicate `let projectiles` causes SyntaxError | ✅ Fixed |
| 2 | **CRITICAL** | `SCREEN_SHAKE_DURATION` not imported | ✅ Fixed |
| 3 | High | All weapons use hardcoded base damage 10 | ✅ Fixed |
| 4 | Medium | Floating damage numbers always white | ✅ Fixed |
| 5 | High | Weapon upgrade level doesn't sync to inventory | ✅ Fixed |
| 6 | Medium | Enemy knockback pushes enemies out of world | ✅ Fixed |
| 7b | Medium | Cooldown upgrade stat has no effect | ✅ Fixed |
| 7 | Low | XP gem `targetDelay` never checked | ✅ Fixed |
| 8 | Low | Ground scroll offset never updated | ✅ Fixed |
