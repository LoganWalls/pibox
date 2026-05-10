import { COLORS, PLAYER_SIZE, PLAYER_SPEED, MAX_HEALTH, WORLD_SIZE, HP_REGEN_RATE, XP_TABLE, WEAPON_DEFS } from './consts.js';

export class Player {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.size = PLAYER_SIZE;
        this.speed = PLAYER_SPEED;
        this.health = MAX_HEALTH;
        this.maxHealth = MAX_HEALTH;
        this.hp = MAX_HEALTH;
        this.alive = true;
        this.damage = 10;
        this.level = 1;
        this.xp = 0;
        this.xpToNextLevel = 10;
        this.score = 0;
        this.gameTime = 0;
        this.coins = 0;
        this.inventory = {}; // weaponId -> level
        this.regenTimer = 0;
        this.hurtFlash = 0;
        this.facingAngle = 0;
        this.walkCycle = 0;
        this._lastKeys = {};
    }

    getCurrentWeaponStats(type) {
        const baseLevel = this.inventory[type] || 0;
        if (baseLevel === 0) return null;
        const def = WEAPON_DEFS[type];
        let damage = def.damage;
        let cooldown = def.cooldown;
        let speed = def.speed;
        let area = 1;
        let pierce = 1;
        let poisonDmg = 0;
        let fireDmg = 0;
        // Apply upgrades
        for (const [upgrade, level] of Object.entries(this.upgrades)) {
            const mult = 1 + level * 0.2;
            switch (upgrade) {
                case 'damage': damage *= mult; break;
                case 'cooldown': cooldown *= (1 / mult); break;
                case 'speed': speed *= mult; break;
                case 'area': area *= mult; break;
                case 'piercing': pierce += level; break;
                case 'poisonDamage': poisonDmg += level * 3; break;
                case 'fireDamage': fireDmg += level * 3; break;
            }
        }
        // Apply upgrade from weapon specific leveling
        const weaponUpgrade = baseLevel - 1;
        damage *= (1 + weaponUpgrade * 0.15);
        return { damage, cooldown, speed, area, pierce, poisonDmg, fireDmg, level: baseLevel };
    }

    addXp(amount) {
        this.xp += amount;
        while (this.xp >= this.xpToNextLevel && this.level < XP_TABLE.length) {
            this.xp -= this.xpToNextLevel;
            this.level++;
            this.xpToNextLevel = XP_TABLE[Math.min(this.level, XP_TABLE.length - 1)] -
                                  XP_TABLE[Math.min(this.level - 1, XP_TABLE.length - 1)];
            this.xpToNextLevel = Math.floor(this.xpToNextLevel * 1.15);
            return true; // leveled up
        }
        return false;
    }

    takeDamage(amount) {
        if (!this.alive) return;
        this.hp -= amount;
        this.hurtFlash = 0.3;
        this.regenTimer = 3; // reset regen
        if (this.hp <= 0) {
            this.hp = 0;
            this.alive = false;
        }
    }

    heal(amount) {
        this.hp = Math.min(this.hp + amount, this.maxHealth);
    }

    update(dt, keys) {
        if (!this.alive) return;
        let dx = 0, dy = 0;
        if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) dx += 1;

        if (dx !== 0 || dy !== 0) {
            const len = Math.sqrt(dx * dx + dy * dy);
            this.x += (dx / len) * this.speed;
            this.y += (dy / len) * this.speed;
            this.facingAngle = Math.atan2(dy, dx);
            this.walkCycle += dt * 10;
            this.regenTimer = 3; // active = no regen
        } else {
            this.regenTimer = Math.min(this.regenTimer + dt, 3);
            if (this.regenTimer >= 3) {
                this.heal(HP_REGEN_RATE * 60 * dt);
            }
        }

        // Clamp to world bounds
        this.x = Math.max(this.size, Math.min(WORLD_SIZE - this.size, this.x));
        this.y = Math.max(this.size, Math.min(WORLD_SIZE - this.size, this.y));

        this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    }

    getHurtFlashColor() {
        if (this.hurtFlash <= 0) return null;
        // Pulse between white and orange during hurt flash
        const pulse = Math.sin(this.hurtFlash * 30);
        if (pulse > 0.3) return '#ffffff';
        if (pulse > -0.3) return '#ffcc99';
        return '#ff8c00';
    }

    draw(ctx) {
        // Death animation - tumbling dead sprite
        if (this.deathAnimTimer > 0) {
            ctx.save();
            ctx.translate(this.x, this.y);
            const tumbleAngle = Date.now() / 80;
            ctx.rotate(tumbleAngle);
            const s = this.size;
            // Dead carrot body (tipped over, no face)
            ctx.fillStyle = '#e74c3c';
            ctx.beginPath();
            ctx.ellipse(0, 0, s, s * 1.3, 0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ff6b35';
            ctx.beginPath();
            ctx.ellipse(-s * 0.1, -s * 0.1, s * 0.5, s * 0.7, 0.3, 0, Math.PI * 2);
            ctx.fill();
            // Simple X eyes
            ctx.strokeStyle = '#333';
            ctx.lineWidth = 2;
            const eyeY = -s * 0.2;
            ctx.beginPath();
            ctx.moveTo(-s * 0.25 - s * 0.08, eyeY - s * 0.08); ctx.lineTo(-s * 0.25 + s * 0.08, eyeY + s * 0.08);
            ctx.moveTo(-s * 0.25 - s * 0.08, eyeY + s * 0.08); ctx.lineTo(-s * 0.25 + s * 0.08, eyeY - s * 0.08);
            ctx.moveTo(s * 0.25 - s * 0.08, eyeY - s * 0.08); ctx.lineTo(s * 0.25 + s * 0.08, eyeY + s * 0.08);
            ctx.moveTo(s * 0.25 - s * 0.08, eyeY + s * 0.08); ctx.lineTo(s * 0.25 + s * 0.08, eyeY - s * 0.08);
            ctx.stroke();
            ctx.restore();
            return;
        }
        if (!this.alive) return;
        const x = this.x;
        const y = this.y;
        const s = this.size;

        ctx.save();
        ctx.translate(x, y);

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, s + 3, s * 0.8, s * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();

        // Body - carrot shape with pulsing hurt flash
        const flashColor = this.getHurtFlashColor();
        const bodyColor = flashColor || '#ff8c00';
        const bodyDark = flashColor ? '#ffcc99' : '#cc7000';
        const bodyLight = flashColor ? '#ffe0cc' : '#ffaa44';

        // Main body (carrot body)
        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.8);
        ctx.quadraticCurveTo(s * 0.9, -s * 0.3, s * 0.5, s * 0.5);
        ctx.quadraticCurveTo(s * 0.3, s * 1.0, 0, s * 1.2);
        ctx.quadraticCurveTo(-s * 0.3, s * 1.0, -s * 0.5, s * 0.5);
        ctx.quadraticCurveTo(-s * 0.9, -s * 0.3, 0, -s * 0.8);
        ctx.fill();

        // Body highlight
        ctx.fillStyle = bodyLight;
        ctx.beginPath();
        ctx.ellipse(-s * 0.15, -s * 0.1, s * 0.25, s * 0.6, -0.2, 0, Math.PI * 2);
        ctx.fill();

        // Body shading
        ctx.fillStyle = bodyDark;
        ctx.beginPath();
        ctx.ellipse(s * 0.1, s * 0.2, s * 0.2, s * 0.4, 0.2, 0, Math.PI * 2);
        ctx.fill();

        // Carrot stripes (horizontal lines)
        ctx.strokeStyle = bodyDark;
        ctx.lineWidth = 2;
        for (let i = -3; i <= 3; i++) {
            const stripeY = i * s * 0.2;
            const halfW = Math.sqrt(1 - (stripeY / (s * 0.9)) ** 2) * s * 0.7;
            if (halfW > 0) {
                ctx.beginPath();
                ctx.moveTo(-halfW, stripeY);
                ctx.lineTo(halfW, stripeY);
                ctx.stroke();
            }
        }

        // Face
        // Eyes
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(-s * 0.2, -s * 0.15, s * 0.22, s * 0.28, 0, 0, Math.PI * 2);
        ctx.ellipse(s * 0.2, -s * 0.15, s * 0.22, s * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();

        // Pupils
        ctx.fillStyle = '#333';
        const pupilOff = Math.sin(this.facingAngle) * s * 0.06;
        const pupilOffY = Math.cos(this.facingAngle) * s * 0.06;
        ctx.beginPath();
        ctx.arc(-s * 0.2 + pupilOff, -s * 0.15 + pupilOffY, s * 0.1, 0, Math.PI * 2);
        ctx.arc(s * 0.2 + pupilOff, -s * 0.15 + pupilOffY, s * 0.1, 0, Math.PI * 2);
        ctx.fill();

        // Eye shine
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-s * 0.25 + pupilOff, -s * 0.22 + pupilOffY, s * 0.04, 0, Math.PI * 2);
        ctx.arc(s * 0.15 + pupilOff, -s * 0.22 + pupilOffY, s * 0.04, 0, Math.PI * 2);
        ctx.fill();

        // Mouth
        ctx.strokeStyle = bodyDark;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, s * 0.15, s * 0.15, 0.1, Math.PI - 0.1);
        ctx.stroke();

        // Cheeks
        ctx.fillStyle = 'rgba(255,100,100,0.3)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.4, s * 0.05, s * 0.12, s * 0.08, 0, 0, Math.PI * 2);
        ctx.ellipse(s * 0.4, s * 0.05, s * 0.12, s * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();

        // Carrot top (green leaves)
        ctx.fillStyle = flashColor ? '#ccffcc' : '#4caf50';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.quadraticCurveTo(-s * 0.3, -s * 1.5, -s * 0.5, -s * 1.8);
        ctx.quadraticCurveTo(-s * 0.1, -s * 1.3, 0, -s * 0.7);
        ctx.fill();

        ctx.fillStyle = flashColor ? '#ccffcc' : '#66bb6a';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.quadraticCurveTo(s * 0.1, -s * 1.6, s * 0.3, -s * 1.9);
        ctx.quadraticCurveTo(s * 0.15, -s * 1.3, 0, -s * 0.7);
        ctx.fill();

        ctx.fillStyle = flashColor ? '#ccffcc' : '#81c784';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.quadraticCurveTo(s * 0.4, -s * 1.2, s * 0.6, -s * 1.4);
        ctx.quadraticCurveTo(s * 0.2, -s * 1.1, 0, -s * 0.7);
        ctx.fill();

        // Leaf veins
        ctx.strokeStyle = '#388e3c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.quadraticCurveTo(-s * 0.2, -s * 1.3, -s * 0.45, -s * 1.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.quadraticCurveTo(s * 0.05, -s * 1.4, s * 0.25, -s * 1.8);
        ctx.stroke();

        // Walking legs animation
        const legAnim = Math.sin(this.walkCycle) * s * 0.2;
        ctx.strokeStyle = bodyDark;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, s * 0.9);
        ctx.lineTo(-s * 0.35 + legAnim, s * 1.1);
        ctx.moveTo(s * 0.2, s * 0.9);
        ctx.lineTo(s * 0.35 - legAnim, s * 1.1);
        ctx.stroke();

        ctx.restore();
    }
}

export { } // Export marker to make this a module
