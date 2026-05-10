# Veggie Survivors — Full Architecture Context

## Project Structure

```
/workspace/veggie-survivors/
├── index.html           # Single-page HTML entry; loads Canvas + game.js as ES module
├── server.js            # Minimal Node.js static-file HTTP server (port 3000)
├── package.json         # Node ES module, no dependencies; `pnpm` package manager
├── pnpm-lock.yaml
├── package-lock.json
├── BUGS.md              # 9 documented bugs (2 critical, 7 gameplay/cosmetic)
├── POLISH.md            # 50 polish/improvement ideas (visual, UI, performance, balancing)
├── src/
│   ├── game.js          # Main entry — game loop, render, input, all state machines
│   ├── player.js        # Player class: movement, HP, XP/leveling, drawing (carrot sprite)
│   ├── enemy.js         # Enemy class + draw functions for 6 enemy types
│   ├── weapons.js       # Weapon class + 6 weapon types, projectiles, enemies, XP gems, particles
│   ├── projectile.js    # Projectile class (trail, homing, bomb behavior)
│   ├── upgrades.js      # Level-up upgrade option generation & application
│   └── consts.js        # All constants: WORLD_SIZE, enemy defs, weapon defs, XP table, colors, envs
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Rendering** | HTML5 Canvas 2D (no engine/framework) |
| **Language** | JavaScript (ES Modules) |
| **Build/Runtime** | Node.js — zero dependencies, ESM via `"type": "module"` in package.json |
| **Serving** | Custom `server.js` using `http`, `fs`, `path`, `url` Node builtins — serves static files on port 3000 |
| **Package Manager** | pnpm@10.33.2 (no third-party deps) |
| **Controls** | WASD / Arrow Keys (keyboard), mouse click for menus |
| **Mobile** | Touch input NOT implemented (noted as polish item #42) |

## Game Engine / Framework

**There is no game engine.** This is a raw Canvas 2D game written from scratch with:
- A `requestAnimationFrame` driven loop in `game.js`
- Delta-time normalization (`dt = Math.min((timestamp - lastTime) / 1000, 0.05)`)
- Manual camera translation (no orthogonal matrix library)
- State machine pattern (menu → playing → levelup → gameover)

## Game States (state machine)

```
STATE_MENU (initGame) → STATE_PLAYING → STATE_LEVELUP → STATE_PLAYING
                                     └─→ STATE_GAMEOVER → (click) → STATE_PLAYING
```

## Main Game Loop (`game.js` `update(timestamp)`, lines ~210-290)

```
1. Compute dt from rAF timestamp
2. Per-state update:
   MENU: animate menu title/carrot
   PLAYING:
     - gameTime, timer advance; ground scroll
     - environment transitions at 3:00 and 6:00
     - enemy spawn (interval decreases with level, queue system)
     - player.update(dt, keys)
     - updateWeapons(dt, player)   ← per-weapon fire logic
     - updateEnemies(dt, player)    ← enemy movement + contact damage
     - updateProjectiles(dt)        ← projectile movement + collision
     - updateBeams(dt)              ← laser beam collision
     - updateXpGems(dt, player)     ← magnet attraction + collection
     - updateParticles(dt)          ← cleanup + drift
     - updateExplosions(dt)         ← cleanup
     - check level-up condition
     - check death condition
   LEVELUP: wait for input
   GAMEOVER: display stats
3. draw() per state (menu / game + UI / game + game-over)
4. requestAnimationFrame(update)
```

## Key Data Flow

```
Player update(dt, keys)
  → moves player.x/y, handles regen, clamps to WORLD_SIZE
  → sets player.facingAngle for weapon targeting

Weapon.update(dt, stats)
  → Finds nearest enemy → spawns Projectile instances
  → For Garlic Shield / Onion Swirl: damages enemies directly in range
  → On kill: spawns XpGem, particles, floating text, increments score/totalKills

Projectile.update(dt)
  → Moves along velocity; homing missiles track nearest enemy
  → Checks collision with enemies (circle vs circle)
  → Bomb projectiles explode at life=0, area damage + knockback

Enemy.update(dt, playerX, playerY)
  → Moves toward player (simple attract)
  → Poison DoT if hasPoison
  → Contact with player: `player.takeDamage(e.damage * dt * 1.5)`

XP Gem.update(dt, player)
  → targetDelay countdown → magnet attraction at distance <120 → collection at overlap
  → On collect: `player.addXp(gem.value)`

Level-up flow:
  player.xp >= player.xpToNextLevel → generateUpgradeOptions(player) → STATE_LEVELUP
  → player picks card → applyUpgrade(effect) → weapon.level++ or mutation stat++
```

## Key Systems

### 1. Player (`src/player.js`)
- **Class:** `Player` with constructor, `update(dt, keys)`, `draw(ctx)`
- Movement: WASD/Arrows with diagonal normalization
- **HP:** 100 base, regen after 3s of no damage (0.02/sec)
- **XP/Leveling:** 20-tier XP table, scaling costs, `addXp()` method
- **Stats:** `getCurrentWeaponStats(type)` — computes per-weapon damage/cooldown/speed/area/pierce/poison/fire from `player.upgrades` + weapon inventory level
- **Drawing:** Carrot sprite with body, leaves, face, walk legs, hurt flash colors

### 2. Enemies (`src/enemy.js`)
- **Class:** `Enemy` with constructor, `update(dt, playerX, playerY)`, `draw(ctx)`
- **6 types** defined in `consts.js`: Caterpillar, Beetle, Slug, Mole, Weevil, Crown (boss)
- Each has: size, baseHp, baseSpeed, baseDamage, baseXP, color, maxPerScreen, spawnWeight
- Level scaling: HP × (1 + level × 0.3), Speed × (1 + level × 0.05), Damage × (1 + level × 0.2)
- **Enemy spawn logic:** Weighted random by level, capped at 80 total on screen
- **Drawing:** Per-type draw functions (segmented caterpillar, beetle shell, slug body, mole, weevil, crown boss with crown graphic)
- Hit flash (white), HP bar, poison indicator (☠), wobble animation

### 3. Weapons (`src/weapons.js`) — 6 types
- **Class:** `Weapon` with `update(dt, stats)`, `draw(ctx)`
- All weapons fire at nearest enemy with cooldown-based timers

| Weapon | ID | Type | Damage | Cooldown | Behavior |
|--------|-----|------|--------|----------|----------|
| Peashooter | PEASHOOTER | projectile | 10 | 1.2s | Direct shot at nearest, pierce=1 |
| Tomato Bomb | TOMATOBOMB | projectile | 30 | 4.0s | Fires bomb, explodes at life=0, area radius 80, knockback |
| Garlic Shield | GARLICSHIELD | aura | 8 | 0.5s | Damages ALL enemies in radius 90 circle every cooldown |
| Corn Missile | CORNMISSILE | projectile | 20 | 1.5s | Homing missile, pierce=3 |
| Spinach Beam | SPINACHBEAM | beam | 15 | 2.5s | Sweeping laser, angle sweeps with sin, length 200 |
| Onion Swirl | ONIONSWIRL | aura | 6 | 0.3s | Spinning blade around player, radius 70 |

- **Shared arrays:** `projectiles[]`, `enemies[]`, `xpGems[]`, `explosions[]`, `particleEffects[]`, `beamCollisions[]`, `floatingTexts[]`, `score`, `totalKills`
- **Spawn helpers:** `spawnXpGem`, `spawnParticles`, `spawnDeathParticles`, `spawnHitSparks`, `spawnGemSparkle`, `spawnExplosionInner`, `spawnFloatingText`

### 4. Projectiles (`src/projectile.js`)
- **Class:** `Projectile` with constructor, `draw(ctx)`
- Properties: position, velocity, damage, pierce (hits before disappearing), size, color, life (3s), trail array
- **Special types:** `isBomb` (explodes at end of life), `isHoming` (tracks nearest enemy)
- **Collision:** Circle vs circle with knockback, poison/DoT application, floating damage numbers

### 5. Upgrades (`src/upgrades.js`)
- **Function:** `generateUpgradeOptions(player)` — generates 3 upgrade cards
- Two categories:
  1. **Weapon upgrades:** Level up owned weapons (damage +30%, selected randomly)
  2. **Mutations:** +1 to a stat (damage, cooldown, speed, maxHp, area, attackSpeed, piercing, projectileSpeed, poisonDamage, fireDamage)
- Uses Fisher-Yates shuffle
- `applyUpgrade(upgrade)` returns the effect object
- `getAvailableUpgrades()` returns the current 3-card set

### 6. Collision System
- **Projectile-enemy:** Circle vs circle, knockback away from projectile direction, pierce limit
- **Enemy-player:** Circle vs circle → contact damage per frame (`damage * dt * 1.5`)
- **Garlic Shield:** Distance check within radius (on cooldown tick)
- **Onion Swirl:** Distance check within orbiting radius (on cooldown tick)
- **Spinach Beam:** Point-to-segment distance (ray cast from player at angle), checks if enemy is within beam width and length
- **XP Gem collection:** Distance check within player.radius + gem.radius

### 7. UI / Rendering (`game.js` draw functions)
- **Canvas:** Auto-sizes to viewport (max 1200×800), responsive on resize
- **Camera:** Translates canvas context by `(-player.x + canvas.width/2, -player.y + canvas.height/2)`
- **Screen shake:** Offset-based, triggered by damage and explosions
- **Overlays:** Damage flash (red), explosion flash (gold), level-up flash (golden burst)

#### HUD elements (all in `drawUI()`):
- Timer (center top)
- Combo counter with timer bar
- Kill counter
- Level display (glowing)
- Enemy count
- Score (top right)
- HP bar (bottom left, gradient fill by HP ratio)
- XP bar (bottom, glow when near level-up)
- Weapon icons with cooldown overlays and level indicators
- Off-screen enemy arrows (directional indicators at screen edges)

## Architecture Diagram

```
index.html
  └── game.js (ES module)
        ├── Player ← player.js
        ├── Weapon, projectiles, enemies, etc. ← weapons.js
        │     ├── Projectile ← projectile.js
        │     └── Enemy ← enemy.js (imports ENEMY_TYPES)
        ├── generateUpgradeOptions ← upgrades.js
        └── WORLD_SIZE, ENEMY_TYPES, WEAPON_DEFS, etc. ← consts.js
```

**Module dependencies (exact):**
- `game.js` imports from: `player.js`, `enemy.js`, `weapons.js`, `upgrades.js`, `consts.js`, `projectile.js`
- `weapons.js` imports from: `consts.js`
- `player.js` imports from: `consts.js`
- `enemy.js` imports from: `consts.js`
- `projectile.js` imports from: nowhere (standalone class)
- `upgrades.js` imports from: `consts.js`

## Constants (`src/consts.js`)
- **World:** 3000×3000, player size 20, speed 3, max health 100, regen 0.02/sec
- **5 mutation types** defined in `MUTATION_DEFS` array
- **20-level XP table** with increasing costs
- **3 environments** (Garden → Kitchen → Frost Forest) that transition at 3:00 and 6:00
- **11 color constants** for UI elements
- **6 weapon definitions** with id, name, emoji, damage, cooldown, speed, pierce, unlock level
- **6 enemy definitions** with name, size, base stats, color, maxPerScreen, spawnWeight

## Known Bugs (from BUGS.md)
| # | Severity | Bug | File |
|---|----------|-----|------|
| 1 | CRITICAL | Duplicate `let projectiles` declaration → SyntaxError, game won't load | weapons.js:453 |
| 2 | CRITICAL | `SCREEN_SHAKE_DURATION` not imported → ReferenceError on explosion | game.js:5,246 |
| 3 | High | All weapon base damages hardcoded to 10 (ignores WEAPON_DEFS) | player.js:~35 |
| 4 | Medium | Floating damage numbers always white (wrong key casing) | weapons.js:~577 |
| 5 | High | Weapon upgrade doesn't sync `player.inventory` | game.js:~83-93 |
| 6 | Medium | Enemy knockback not clamped to world bounds | weapons.js:~530 |
| 7b | Medium | Cooldown upgrade stat has no effect (cdMult = 1 hardcoded) | weapons.js:47 |
| 7 | Low | XP gem targetDelay never checked | weapons.js:~308 |
| 8 | Low | groundPatternOffset never incremented | game.js:31 |

## Start Here
1. **`src/consts.js`** — Open first. All game constants, definitions, and balance values live here. This is the single source of truth for everything that appears in-game.
2. **`src/player.js`** — Understand the Player class, stat computation, and how upgrades affect weapons.
3. **`src/weapons.js`** — Largest file. Contains Weapon class, all update/update collision loops, spawn helpers, and shared mutable arrays. Core of the combat loop.
4. **`src/game.js`** — The orchestrator. Game loop, state machine, camera, rendering, input. Line ~210 is the main update loop; line ~290 starts the draw functions.
5. **`BUGS.md`** — Read this for the list of known issues that need fixing before the game runs properly.
