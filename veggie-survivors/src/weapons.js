import { WEAPON_DEFS, WORLD_SIZE } from './consts.js';
import { Projectile } from './projectile.js';

export class Weapon {
    constructor(type) {
        const def = WEAPON_DEFS[type];
        if (!def) return;
        this.type = type;
        this.id = def.id;
        this.name = def.name;
        this.desc = def.desc;
        this.damage = def.damage;
        this.cooldown = def.cooldown;
        this.currentCooldown = 0;
        this.area = 1;
        this.level = 1;
        this.totalDamage = 0;
        this.hitCount = 0;
        this.active = false;
        this.fireAngle = 0;
        this._garlicPhase = 0;
        this.fireTimer = 0;
        this.beamAngle = 0;
        this.beamAngleDir = 1;
        this.onionRadius = 0;
        this.onionAngle = 0;
        this._lastHitTime = 0;
        this._garlicShieldCooldown = 0;
        this._onionSwirlCooldown = 0;
        this.onionFlash = 0;
    }

    getStats() {
        return {
            damage: this.damage,
            cooldown: this.cooldown,
            speed: WEAPON_DEFS[this.type].speed,
            area: this.area,
            pierce: WEAPON_DEFS[this.type].pierce,
            poisonDmg: 0,
            fireDmg: 0,
            size: WEAPON_DEFS[this.type].size || 0,
            radius: WEAPON_DEFS[this.type].radius || 0,
            angle: WEAPON_DEFS[this.type].angle || 0,
            length: WEAPON_DEFS[this.type].length || 0,
        };
    }

    update(dt, stats) {
        const areaMult = stats.area;
        const cdMult = this.cooldown / stats.cooldown;
        this.area = areaMult;
        this.lastStats = stats;

        // Track cooldown progress (0 = ready, 1 = at cooldown max)
        this._cdProgress = this.currentCooldown / this.cooldown;

        if (this.currentCooldown > 0) {
            this.currentCooldown -= dt;
            return;
        }

        switch (this.type) {
            case 'peashooter':
                this._firePeashooter(stats);
                break;
            case 'tomatobomb':
                this._fireTomatoBomb(stats);
                break;
            case 'garlicshield':
                this._garlicShieldHit(dt, stats);
                break;
            case 'cornmissile':
                this._fireMissile(stats);
                break;
            case 'spinachbeam':
                this._fireSpinachBeam(stats);
                break;
            case 'onionswirl':
                this._onionSwirlHit(dt, stats);
                break;
        }
        this._garlicPhase += 0.02;
        this.currentCooldown = this.cooldown * cdMult;
    }

    _firePeashooter(stats) {
        // Find nearest enemy
        const nearest = this._findNearestEnemy(300 * stats.area);
        if (nearest) {
            const dirX = nearest.x - this.playerX;
            const dirY = nearest.y - this.playerY;
            const dist = Math.sqrt(dirX * dirX + dirY * dirY);
            projectiles.push(new Projectile(
                this.playerX, this.playerY,
                (dirX / dist) * stats.speed,
                (dirY / dist) * stats.speed,
                stats.damage,
                stats.pierce,
                stats.size,
                WEAPON_DEFS[this.type].color,
                this.id,
                stats.poisonDmg,
                stats.fireDmg
            ));
        }
    }

    _fireTomatoBomb(stats) {
        const nearest = this._findNearestEnemy(400 * stats.area);
        if (nearest) {
            const travelX = nearest.x - this.playerX;
            const travelY = nearest.y - this.playerY;
            const travelDist = Math.sqrt(travelX * travelX + travelY * travelY);
            const speed = 4;
            projectiles.push(new Projectile(
                this.playerX, this.playerY,
                (travelX / travelDist) * speed,
                (travelY / travelDist) * speed,
                stats.damage,
                0,
                stats.size,
                '#ff5722',
                this.id,
                0,
                0,
                true // isBomb
            ));
        }
    }

    _fireMissile(stats) {
        const target = this._findNearestEnemy(350 * stats.area);
        if (target) {
            const dirX = target.x - this.playerX;
            const dirY = target.y - this.playerY;
            const dist = Math.sqrt(dirX * dirX + dirY * dirY);
            projectiles.push(new Projectile(
                this.playerX, this.playerY,
                (dirX / dist) * stats.speed,
                (dirY / dist) * stats.speed,
                stats.damage,
                stats.pierce,
                stats.size,
                WEAPON_DEFS[this.type].color,
                this.id,
                0,
                0,
                false,
                true // isHoming
            ));
        }
    }

    _fireSpinachBeam(stats) {
        // Determine a direction - alternate between facing the nearest enemy
        this.fireTimer += 0.05;
        const nearest = this._findNearestEnemy(500 * stats.area);
        this.fireAngle = nearest
            ? Math.atan2(nearest.y - this.playerY, nearest.x - this.playerX)
            : this.fireAngle;

        // Sparkle particles at beam origin
        for (let i = 0; i < 8; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 2 + Math.random() * 3;
            particleEffects.push({
                x: this.playerX, y: this.playerY,
                vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                life: 0.3, maxLife: 0.3,
                color: '#ffff00', size: 3 + Math.random() * 2
            });
        }

        // Sweep the beam
        const beamAngle = this.fireAngle + Math.sin(this.fireTimer) * stats.angle;
        const beamLength = stats.length * stats.area;
        beamCollisions.push({
            x: this.playerX,
            y: this.playerY,
            angle: beamAngle,
            length: beamLength,
            damage: stats.damage,
            pierce: stats.pierce,
            poisonDmg: stats.poisonDmg,
            fireDmg: stats.fireDmg,
            width: 8 + stats.area * 2,
            life: 0.2,
        });
    }

    _garlicShieldHit(dt, stats) {
        if (!this._garlicShieldCooldown) this._garlicShieldCooldown = 0;
        this._garlicShieldCooldown += dt;
        if (this._garlicShieldCooldown < stats.cooldown) return;
        this._garlicShieldCooldown = 0;
        const radius = stats.radius * stats.area;
        // Damage all enemies in range
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < radius + enemy.size) {
                const killed = enemy.takeDamage(stats.damage);
                if (killed) {
                    this._onEnemyKilled(enemy);
                }
                this.totalDamage += stats.damage;
                this.hitCount++;
            }
        }
        // Visual aura
        particleEffects.push({
            x: this.playerX,
            y: this.playerY,
            radius: radius * 0.9,
            color: 'rgba(232,213,183,0.15)',
            life: 0.1,
            maxLife: 0.1,
            type: 'circle',
        });
    }

    _onionSwirlHit(dt, stats) {
        this.onionAngle += 0.08;
        if (!this._onionSwirlCooldown) this._onionSwirlCooldown = 0;
        this._onionSwirlCooldown += dt;
        if (this._onionSwirlCooldown < stats.cooldown) return;
        this._onionSwirlCooldown = 0;
        this.onionFlash = 0.15;
        const radius = stats.radius * stats.area;
        const swirlX = this.playerX + Math.cos(this.onionAngle) * radius * 0.5;
        const swirlY = this.playerY + Math.sin(this.onionAngle) * radius * 0.5;

        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            const dx = enemy.x - swirlX;
            const dy = enemy.y - swirlY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < radius + enemy.size) {
                const killed = enemy.takeDamage(stats.damage);
                if (killed) this._onEnemyKilled(enemy);
                this.totalDamage += stats.damage;
                this.hitCount++;
            }
        }
    }

    _onEnemyKilled(enemy) {
        spawnXpGem(enemy.x, enemy.y, enemy.xp);
        spawnDeathParticles(enemy.x, enemy.y, enemy.color);
        score += enemy.xp;
    }

    _findNearestEnemy(maxDist) {
        let nearest = null;
        let nearestDist = maxDist;
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            const dx = enemy.x - this.playerX;
            const dy = enemy.y - this.playerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < nearestDist) {
                nearestDist = dist;
                nearest = enemy;
            }
        }
        return nearest;
    }

    draw(ctx) {
        const stats = this.lastStats || this.getStats();
        const radius = stats.radius * stats.area;
        if (this.type === 'onionswirl') {
            // Draw onion rings
            ctx.save();
            ctx.translate(this.playerX, this.playerY);
            // Inner ring
            ctx.strokeStyle = WEAPON_DEFS.onionswirl.color;
            ctx.lineWidth = 2;
            ctx.globalAlpha = 0.6 + (this.onionFlash || 0);
            ctx.beginPath();
            ctx.arc(0, 0, radius * 0.8, 0, Math.PI * 2);
            ctx.stroke();
            // Outer ring
            ctx.beginPath();
            ctx.arc(0, 0, radius * 1.1, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
            // Main dashed ring
            ctx.strokeStyle = WEAPON_DEFS.onionswirl.color;
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            // Slash indicators that flash on hit
            if (this.onionFlash > 0) {
                ctx.strokeStyle = `rgba(255,255,255,${this.onionFlash})`;
                ctx.lineWidth = 2;
                for (let i = 0; i < 8; i++) {
                    const a = this.onionAngle * 1.3 + i * Math.PI / 4;
                    const sx = Math.cos(a) * radius;
                    const sy = Math.sin(a) * radius;
                    ctx.beginPath();
                    ctx.moveTo(sx - Math.cos(a) * 8, sy - Math.sin(a) * 8);
                    ctx.lineTo(sx + Math.cos(a) * 8, sy + Math.sin(a) * 8);
                    ctx.stroke();
                }
            }
            // Draw spinning blades
            ctx.fillStyle = WEAPON_DEFS.onionswirl.color;
            for (let i = 0; i < 4; i++) {
                const a = this.onionAngle + i * Math.PI / 2;
                const bx = Math.cos(a) * radius * 0.5;
                const by = Math.sin(a) * radius * 0.5;
                ctx.save();
                ctx.translate(bx, by);
                ctx.rotate(a + Math.PI / 2);
                ctx.fillRect(-6, -2, 12, 4);
                ctx.restore();
            }
            ctx.restore();
        }
        if (this.type === 'garlicshield') {
            ctx.save();
            // Pulsing filled aura
            const pulseAlpha = 0.12 + 0.08 * Math.sin(this._garlicPhase * 10);
            ctx.fillStyle = `rgba(76, 175, 80, ${pulseAlpha})`;
            ctx.beginPath();
            ctx.arc(this.playerX, this.playerY, radius, 0, Math.PI * 2);
            ctx.fill();
            // Dashed ring
            ctx.strokeStyle = 'rgba(232,213,183,0.3)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(this.playerX, this.playerY, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            // Small garlic decorations around circle
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2 + this._garlicPhase;
                ctx.fillStyle = 'rgba(232,213,183,0.5)';
                ctx.beginPath();
                ctx.arc(
                    this.playerX + Math.cos(a) * radius,
                    this.playerY + Math.sin(a) * radius,
                    3, 0, Math.PI * 2
                );
                ctx.fill();
            }
            // Orbiting garlic particles
            for (let i = 0; i < 4; i++) {
                const a = this._garlicPhase * 3 + i * Math.PI / 2;
                const px = this.playerX + Math.cos(a) * (radius + 10);
                const py = this.playerY + Math.sin(a) * (radius + 10);
                ctx.fillStyle = '#a5d6a7';
                ctx.beginPath();
                ctx.arc(px, py, 4, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
}

export let projectiles = [];
export let enemies = [];
export let score = 0;
export let totalKills = 0;
export let beamCollisions = [];
export let particleEffects = [];

export function spawnXpGem(x, y, value) {
    const gems = [];
    const values = value > 50 ? [30, 20] : value > 15 ? [10, 5] : [5];
    let remaining = value;
    for (const v of values) {
        if (remaining <= 0) break;
        const amt = Math.min(v, remaining);
        gems.push({
            x: x + (Math.random() - 0.5) * 20,
            y: y + (Math.random() - 0.5) * 20,
            value: amt,
            size: 4 + (amt / 10) * 2,
            alive: true,
            angle: Math.random() * Math.PI * 2,
            speed: 0.5 + Math.random() * 0.5,
            targetDelay: 1 + Math.random(),
        });
        remaining -= amt;
    }
    xpGems.push(...gems);
}

export function spawnParticles(x, y, color, count, speedMult = 1) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (1 + Math.random() * 3) * speedMult;
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 4,
            color,
            life: 0.3 + Math.random() * 0.4,
            maxLife: 0.7,
            type: 'dot',
        });
    }
}

export function spawnDeathParticles(x, y, color, count = 15) {
    // Main burst - increased from 8
    spawnParticles(x, y, color, count, 1.5);
    // White-hot inner burst
    for (let i = 0; i < 6; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2 + Math.random() * 4;
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1.5 + Math.random() * 2,
            color: '#ffffff',
            life: 0.15 + Math.random() * 0.2,
            maxLife: 0.35,
            type: 'dot',
        });
    }
}

export function spawnHitSparks(x, y, color) {
    // 4 bright, fast sparks on projectile hit
    for (let i = 0; i < 4; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3 + Math.random() * 5;
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1.5 + Math.random() * 1.5,
            color,
            life: 0.15 + Math.random() * 0.1,
            maxLife: 0.25,
            type: 'dot',
        });
    }
}

export function spawnGemSparkle(x, y) {
    // 6 sparkle particles on gem collection (bigger burst)
    for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.3;
        const speed = 1.5 + Math.random() * 3;
        const colors = ['#ffd700', '#87ceeb', '#ffffff', '#ffe4b5'];
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1.5 + Math.random() * 3,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 0.3 + Math.random() * 0.2,
            maxLife: 0.5,
            type: 'dot',
        });
    }
    // Add a couple of sparkle circles
    for (let i = 0; i < 2; i++) {
        particleEffects.push({
            x, y,
            radius: 4 + Math.random() * 4,
            color: 'rgba(255,215,0,0.3)',
            life: 0.3 + Math.random() * 0.1,
            maxLife: 0.4,
            type: 'circle',
        });
    }
}

export function spawnExplosionInner(x, y) {
    // White-hot core of explosion
    for (let i = 0; i < 8; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 2;
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 3,
            color: '#ffffff',
            life: 0.2 + Math.random() * 0.15,
            maxLife: 0.35,
            type: 'dot',
        });
    }
}

export function spawnPlayerDeathParticles(x, y) {
    // Large burst on player death
    spawnParticles(x, y, '#ff8c00', 30, 2);
    // White-hot core
    for (let i = 0; i < 15; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3 + Math.random() * 5;
        particleEffects.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 3,
            color: '#ffffff',
            life: 0.2 + Math.random() * 0.3,
            maxLife: 0.5,
            type: 'dot',
        });
    }
}

// Floating damage numbers
export let floatingTexts = [];

export function spawnFloatingText(x, y, text, color = '#ffffff', size = 12) {
    const offsetX = (Math.random() - 0.5) * 8;
    const offsetY = (Math.random() - 0.5) * 8;
    const finalSize = size || (10 + Math.random() * 4);
    floatingTexts.push({
        x: x + offsetX,
        y: y + offsetY,
        text, color, size: finalSize,
        vy: -40,
        life: 0.6,
        maxLife: 0.6,
    });
}

export function spawnAmbientParticles() {
    ambientParticles = [];
    for (let i = 0; i < 25; i++) {
        ambientParticles.push({
            x: Math.random() * WORLD_SIZE,
            y: Math.random() * WORLD_SIZE,
            vx: (Math.random() - 0.5) * 0.3,
            vy: (Math.random() - 0.5) * 0.3,
            size: 1 + Math.random() * 2,
            alpha: 0.1 + Math.random() * 0.2,
            color: ['#a8e6cf', '#ffd3b6', '#ffaaa5', '#dcedc1', '#ffd700'][Math.floor(Math.random() * 5)],
        });
    }
}

export function updateAmbientParticles() {
    for (const p of ambientParticles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = WORLD_SIZE;
        if (p.x > WORLD_SIZE) p.x = 0;
        if (p.y < 0) p.y = WORLD_SIZE;
        if (p.y > WORLD_SIZE) p.y = 0;
    }
}

export function updateWeapons(dt, player) {
    for (const [type, level] of Object.entries(player.inventory)) {
        if (level === 0) continue;
        const weapon = player.weapons.find(w => w.id === WEAPON_DEFS[type].id);
        if (!weapon) continue;

        weapon.playerX = player.x;
        weapon.playerY = player.y;
        const stats = player.getCurrentWeaponStats(type);
        if (!stats) continue;
        weapon.update(dt, stats);
    }
}

export function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.life -= dt;

        // Homing
        if (p.isHoming && enemies.length > 0) {
            let nearest = null;
            let nearestDist = 150;
            for (const e of enemies) {
                if (!e.alive) continue;
                const dx = e.x - p.x;
                const dy = e.y - p.y;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < nearestDist) { nearestDist = d; nearest = e; }
            }
            if (nearest) {
                const nx = nearest.x - p.x;
                const ny = nearest.y - p.y;
                const nd = Math.sqrt(nx * nx + ny * ny);
                if (nd > 0) {
                    const accel = 3;
                    p.vx += (nx / nd) * accel * dt;
                    p.vy += (ny / nd) * accel * dt;
                    const spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
                    if (spd > p.speed) {
                        p.vx = (p.vx / spd) * p.speed;
                        p.vy = (p.vy / spd) * p.speed;
                    }
                }
            }
        }

        p.x += p.vx * 60 * dt;
        p.y += p.vy * 60 * dt;

        // Update trail
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 10) p.trail.shift();

        // Out of world
        if (p.x < -100 || p.x > WORLD_SIZE + 100 || p.y < -100 || p.y > WORLD_SIZE + 100) {
            projectiles.splice(i, 1);
            continue;
        }

        if (p.life <= 0) {
            if (p.isBomb) {
                // Explode with inner particles
                explosions.push({ x: p.x, y: p.y, radius: 60, life: 0.3, maxLife: 0.3 });
                spawnExplosionInner(p.x, p.y);
                for (const e of enemies) {
                    if (!e.alive) continue;
                    const dx = e.x - p.x;
                    const dy = e.y - p.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 60 + e.size) {
                        // Knockback from explosion
                        if (dist > 0) {
                            const kb = 12 * (1 - dist / 80);
                            e.x += (dx / dist) * kb;
                            e.y += (dy / dist) * kb;
                            e.stunFlash = 0.4;
                        }
                        e.x = Math.max(e.size, Math.min(WORLD_SIZE - e.size, e.x));
                        e.y = Math.max(e.size, Math.min(WORLD_SIZE - e.size, e.y));
                        const dmg = p.damage * (1 - dist / 80);
                        if (e.takeDamage(dmg)) {
                            spawnXpGem(e.x, e.y, e.xp);
                            spawnDeathParticles(e.x, e.y, e.color, 15);
                            score += e.xp;
                            spawnFloatingText(e.x, e.y - e.size, `-${Math.floor(dmg)}`, '#ff9800', 11);
                        }
                    }
                }
            }
            projectiles.splice(i, 1);
            continue;
        }

        // Check collision with enemies
        let hasHit = [];
        for (const e of enemies) {
            if (!e.alive || hasHit.includes(e)) continue;
            const dx = e.x - p.x;
            const dy = e.y - p.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < p.size + e.size) {
                // Knockback enemy
                const knockbackDist = 6;
                const knockDirX = (e.x - p.x);
                const knockDirY = (e.y - p.y);
                const knockDist = Math.sqrt(knockDirX * knockDirX + knockDirY * knockDirY);
                if (knockDist > 0) {
                    e.x += (knockDirX / knockDist) * knockbackDist;
                    e.y += (knockDirY / knockDist) * knockbackDist;
                    e.stunFlash = 0.4;
                }
                // Spawn hit sparks
                spawnHitSparks(e.x, e.y, e.color);
                const killed = e.takeDamage(p.damage);
                if (killed) {
                    spawnXpGem(e.x, e.y, e.xp);
                    spawnDeathParticles(e.x, e.y, e.color);
                    score += e.xp;
                }
                if (p.poisonDmg > 0) {
                    e.hasPoison = true;
                    e.poisonTimer = 3;
                    e.poisonDamage = p.poisonDmg;
                }
                // Floating damage number
                spawnFloatingText(e.x, e.y - e.size, `-${Math.floor(p.damage)}`, p.color, 11);
                p.hits++;
                hasHit.push(e);
                if (p.hits >= p.pierce + 1) {
                    break;
                }
            }
        }
    }
}

export function updateBeams(dt) {
    for (let i = beamCollisions.length - 1; i >= 0; i--) {
        const beam = beamCollisions[i];
        beam.life -= dt;
        if (beam.life <= 0) {
            beamCollisions.splice(i, 1);
            continue;
        }
        // Damage enemies in the beam path
        for (const e of enemies) {
            if (!e.alive) continue;
            const dx = e.x - beam.x;
            const dy = e.y - beam.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > beam.length) continue;
            // Check if enemy is in beam angle
            const angleToEnemy = Math.atan2(dy, dx);
            let angleDiff = Math.abs(angleToEnemy - beam.angle);
            if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff;
            if (angleDiff < beam.width / beam.length + e.size / dist) {
                spawnHitSparks(e.x, e.y, e.color);
                const killed = e.takeDamage(beam.damage);
                if (killed) {
                    spawnXpGem(e.x, e.y, e.xp);
                    spawnDeathParticles(e.x, e.y, e.color);
                    score += e.xp;
                }
                // End-of-beam spark puffs
                for (let i = 0; i < 4; i++) {
                    const angle = Math.random() * Math.PI * 2;
                    particleEffects.push({
                        x: e.x, y: e.y,
                        vx: Math.cos(angle) * 2, vy: Math.sin(angle) * 2,
                        life: 0.2, maxLife: 0.2, color: '#ffeb3b', size: 2 + Math.random() * 2
                    });
                }
                spawnFloatingText(e.x, e.y - e.size, `-${Math.floor(beam.damage)}`, '#00e676', 11);
                if (beam.poisonDmg > 0) {
                    e.hasPoison = true;
                    e.poisonTimer = 2;
                    e.poisonDamage = beam.poisonDmg;
                }
            }
        }
    }
}

export function updateXpGems(dt, player, canvas) {
    for (let i = xpGems.length - 1; i >= 0; i--) {
        const gem = xpGems[i];
        if (!gem.alive) {
            xpGems.splice(i, 1);
            continue;
        }

        // Distance-based gem update (POLISH #32): skip far-away gems
        const dxg = player.x - gem.x;
        const dyg = player.y - gem.y;
        if (dxg * dxg + dyg * dyg > (canvas.width + 300) * (canvas.width + 300)) continue;

        gem.angle += dt * 2;

        // Wait for targetDelay before attracting
        if (gem.targetDelay > 0) {
            gem.targetDelay -= dt;
            continue;
        }

        const dx = player.x - gem.x;
        const dy = player.y - gem.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Snap attraction when very close
        let pullStrength = 8;
        if (dist < 60) pullStrength = 20;
        else if (dist < 100) pullStrength = 12;

        // Attract when close
        if (dist < 120) {
            gem.x += (dx / dist) * pullStrength * dt * 60;
            gem.y += (dy / dist) * pullStrength * dt * 60;
        }

        if (dist < player.size + gem.size) {
            spawnGemSparkle(gem.x, gem.y);
            player.addXp(gem.value);
            xpGems.splice(i, 1);
        }
    }
}

export let xpGems = [];
export let explosions = [];
export let ambientParticles = [];

export function updateExplosions(dt) {
    for (let i = explosions.length - 1; i >= 0; i--) {
        explosions[i].life -= dt;
        if (explosions[i].life <= 0) explosions.splice(i, 1);
    }
}

export function updateParticles(dt) {
    for (let i = particleEffects.length - 1; i >= 0; i--) {
        const p = particleEffects[i];
        p.life -= dt;
        if (p.life <= 0) {
            particleEffects.splice(i, 1);
            continue;
        }
        if (p.vx !== undefined) {
            p.x += p.vx * 60 * dt;
            p.y += p.vy * 60 * dt;
            p.vx *= 0.95;
            p.vy *= 0.95;
        }
    }
}

export function setScore(val) {
    score = val;
}

export function updateEnemies(dt, player, canvas) {
    let killsThisUpdate = 0;
    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const distSq = dx * dx + dy * dy;
        const dist = Math.sqrt(distSq);

        // Off-screen culling (POLISH #31): skip far enemies entirely
        if (distSq > (canvas.width + 200) * (canvas.width + 200)) {
            e.update(dt, player.x, player.y);
            if (!e.alive) {
                killsThisUpdate++;
                totalKills++;
                enemies.splice(i, 1);
            }
            continue;
        }

        e.update(dt, player.x, player.y);
        if (!e.alive) {
            killsThisUpdate++;
            totalKills++;
            enemies.splice(i, 1);
        }

        // Contact damage
        if (dist < e.size + player.size && player.alive) {
            player.takeDamage(e.damage * dt * 1.5);
        }

        // Near-miss indicator (POLISH #47)
        // Near-miss indicator: enemy gets close but doesn't touch (POLISH #47)
        const nearMissZone = e.size + player.size + 8;
        if (dist < nearMissZone && dist >= e.size + player.size && player.alive && !e.nearMissShown) {
            spawnFloatingText(player.x, player.y - player.size - 20, '*Phew!*', '#ffeb3b', 14);
            e.nearMissShown = true;
        }
        if (dist >= nearMissZone) e.nearMissShown = false;
    }
    return killsThisUpdate;
}
