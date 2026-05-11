import { ENEMY_TYPES } from './consts.js';

const enemyDrawFns = {
    caterpillar: (ctx, x, y, size, angle, color, colorDark) => {
        // Draw a segmented caterpillar
        const segments = 4;
        const segSize = size * 0.35;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        for (let i = segments - 1; i >= 0; i--) {
            const sx = -i * segSize * 1.2;
            ctx.fillStyle = i % 2 === 0 ? color : colorDark;
            ctx.beginPath();
            ctx.arc(sx, 0, segSize, 0, Math.PI * 2);
            ctx.fill();
        }
        // Eyes
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(size * 0.25, -size * 0.15, size * 0.15, 0, Math.PI * 2);
        ctx.arc(size * 0.25, size * 0.15, size * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(size * 0.3, -size * 0.15, size * 0.07, 0, Math.PI * 2);
        ctx.arc(size * 0.3, size * 0.15, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
        // Antennae
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(size * 0.3, -size * 0.15);
        ctx.quadraticCurveTo(size * 0.6, -size * 0.5, size * 0.7, -size * 0.35);
        ctx.moveTo(size * 0.3, size * 0.15);
        ctx.quadraticCurveTo(size * 0.6, size * 0.5, size * 0.7, size * 0.35);
        ctx.stroke();
        ctx.restore();
    },
    beetle: (ctx, x, y, size, angle, color, colorDark) => {
        // Draw a beetle with shell
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Shell
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colorDark;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.7, size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Line down middle
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.5);
        ctx.lineTo(0, size * 0.5);
        ctx.stroke();
        // Head
        ctx.fillStyle = colorDark;
        ctx.beginPath();
        ctx.arc(size * 0.7, 0, size * 0.35, 0, Math.PI * 2);
        ctx.fill();
        // Eyes
        ctx.fillStyle = '#ff0';
        ctx.beginPath();
        ctx.arc(size * 0.9, -size * 0.12, size * 0.08, 0, Math.PI * 2);
        ctx.arc(size * 0.9, size * 0.12, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
        // Legs
        ctx.strokeStyle = colorDark;
        ctx.lineWidth = 2;
        for (let i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(-size * 0.3, i * size * 0.3);
            ctx.lineTo(-size * 0.6, i * size * 0.8);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(size * 0.2, i * size * 0.3);
            ctx.lineTo(size * 0.5, i * size * 0.8);
            ctx.stroke();
        }
        ctx.restore();
    },
    slug: (ctx, x, y, size, angle, color) => {
        // Draw a slimy slug
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Body - elongated
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 1.4, size * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        // Highlight
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.ellipse(0, -size * 0.15, size * 1.2, size * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        // Slime trail
        ctx.fillStyle = 'rgba(200,200,200,0.2)';
        ctx.beginPath();
        ctx.ellipse(-size * 0.5, size * 0.3, size, size * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // Eyes on stalks
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(size * 1.0, -size * 0.15);
        ctx.lineTo(size * 1.2, -size * 0.5);
        ctx.moveTo(size * 0.8, -size * 0.1);
        ctx.lineTo(size * 1.0, -size * 0.45);
        ctx.stroke();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(size * 1.2, -size * 0.5, size * 0.1, 0, Math.PI * 2);
        ctx.arc(size * 1.0, -size * 0.45, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    },
    mole: (ctx, x, y, size, angle, color, colorDark) => {
        // Draw a mole
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Body
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 1.2, size * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        // Fur texture
        ctx.fillStyle = colorDark;
        for (let i = 0; i < 6; i++) {
            const fx = (Math.random() - 0.5) * size * 1.5;
            const fy = (Math.random() - 0.5) * size * 1.0;
            ctx.beginPath();
            ctx.arc(fx, fy, size * 0.08, 0, Math.PI * 2);
            ctx.fill();
        }
        // Big nose
        ctx.fillStyle = '#f48fb1';
        ctx.beginPath();
        ctx.ellipse(size * 1.0, 0, size * 0.3, size * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // Eyes (tiny)
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(size * 0.5, -size * 0.3, size * 0.1, 0, Math.PI * 2);
        ctx.arc(size * 0.5, size * 0.3, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        // Claws
        ctx.strokeStyle = '#555';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
            const a = -0.3 + i * 0.3;
            ctx.beginPath();
            ctx.moveTo(size * 0.7, size * 0.5 + a * size * 2);
            ctx.lineTo(size * 1.1, size * 0.7 + a * size * 2);
            ctx.stroke();
        }
        ctx.restore();
    },
    weevil: (ctx, x, y, size, angle, color, colorDark) => {
        // Draw a big weevil
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Body
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colorDark;
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.7, size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Spots
        ctx.fillStyle = '#b71c1c';
        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.arc(-size * 0.2 + i * size * 0.25, 0, size * 0.15, 0, Math.PI * 2);
            ctx.fill();
        }
        // Head with snout
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(size * 0.8, 0, size * 0.3, size * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();
        // Snout
        ctx.fillStyle = colorDark;
        ctx.beginPath();
        ctx.ellipse(size * 1.2, 0, size * 0.25, size * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        // Eyes
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(size * 0.75, -size * 0.25, size * 0.15, 0, Math.PI * 2);
        ctx.arc(size * 0.75, size * 0.25, size * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(size * 0.82, -size * 0.25, size * 0.07, 0, Math.PI * 2);
        ctx.arc(size * 0.82, size * 0.25, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
        // Legs
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 2.5;
        for (let side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
                const yOff = -size * 0.3 + i * size * 0.3;
                ctx.beginPath();
                ctx.moveTo(0, yOff);
                ctx.lineTo(size * 0.3, yOff + side * size * 0.5);
                ctx.stroke();
            }
        }
        ctx.restore();
    },
    crown: (ctx, x, y, size, angle, color, colorDark) => {
        // Draw the boss - Royal Caterpillar
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Body segments (more)
        const segments = 6;
        const segSize = size * 0.45;
        for (let i = segments - 1; i >= 0; i--) {
            const sx = -i * segSize * 1.1;
            ctx.fillStyle = i % 2 === 0 ? color : colorDark;
            ctx.beginPath();
            ctx.arc(sx, 0, segSize, 0, Math.PI * 2);
            ctx.fill();
            // Gold trim
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(sx, 0, segSize, 0, Math.PI * 2);
            ctx.stroke();
        }
        // Crown
        ctx.fillStyle = '#ffd700';
        const cx = size * 0.6;
        const crownH = size * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.4, -size * 0.2);
        ctx.lineTo(cx - size * 0.45, -size * 0.2 - crownH);
        ctx.lineTo(cx - size * 0.2, -size * 0.2 - crownH * 0.6);
        ctx.lineTo(cx, -size * 0.2 - crownH);
        ctx.lineTo(cx + size * 0.2, -size * 0.2 - crownH * 0.6);
        ctx.lineTo(cx + size * 0.45, -size * 0.2 - crownH);
        ctx.lineTo(cx + size * 0.4, -size * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#b8860b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Crown gems
        ctx.fillStyle = '#ff0000';
        ctx.beginPath();
        ctx.arc(cx, -size * 0.2 - crownH * 0.7, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        // Crown sparkle dots (twinkle)
        const sparkleT = Date.now() / 200;
        ctx.fillStyle = '#fff';
        const sparklePositions = [
            [cx - size * 0.5, -size * 0.2 - crownH * 0.9],
            [cx + size * 0.5, -size * 0.2 - crownH * 0.9],
            [cx, -size * 0.2 - crownH * 1.3],
        ];
        for (let s = 0; s < sparklePositions.length; s++) {
            const [sx, sy] = sparklePositions[s];
            const alpha = 0.4 + 0.6 * Math.abs(Math.sin(sparkleT + s * 2.1));
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(sx, sy, size * 0.06, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        // Eyes (scary)
        ctx.fillStyle = '#ff0';
        ctx.beginPath();
        ctx.arc(size * 0.5, -size * 0.12, size * 0.22, 0, Math.PI * 2);
        ctx.arc(size * 0.5, size * 0.12, size * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(size * 0.6, -size * 0.12, size * 0.1, 0, Math.PI * 2);
        ctx.arc(size * 0.6, size * 0.12, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        // Angry eyebrows
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(size * 0.3, -size * 0.35);
        ctx.lineTo(size * 0.6, -size * 0.25);
        ctx.moveTo(size * 0.3, size * 0.35);
        ctx.lineTo(size * 0.6, size * 0.25);
        ctx.stroke();
        ctx.restore();
    },
};

export class Enemy {
    constructor(x, y, type, level) {
        const def = ENEMY_TYPES[type];
        this.x = x;
        this.y = y;
        this.type = type;
        this.name = def.name;
        this.size = def.size;
        this.baseHp = def.baseHp;
        this.hp = def.baseHp * (1 + level * 0.1);
        this.maxHp = this.hp;
        this.baseSpeed = def.baseSpeed;
        this.speed = def.baseSpeed * (1 + level * 0.03);
        this.baseDamage = def.baseDamage;
        this.damage = def.baseDamage * (1 + level * 0.1);
        this.baseXP = def.baseXP;
        this.xp = Math.floor(this.baseXP * (1 + level * 0.15));
        this.color = def.color;
        this.colorDark = def.colorDark;
        this.alive = true;
        this.hasPoison = false;
        this.poisonTimer = 0;
        this.poisonDamage = 1;
        this.angle = 0;
        this.hitFlash = 0;
        this.wobble = Math.random() * Math.PI * 2;
    }

    takeDamage(amount) {
        this.hp -= amount;
        this.hitFlash = 0.15;
        if (this.hp <= 0) {
            this.alive = false;
        }
        return this.hp <= 0;
    }

    update(dt, playerX, playerY) {
        // Reset near-miss flag each frame so new near-misses can trigger
        this.nearMissShown = false;

        // Poison damage
        if (this.hasPoison) {
            this.poisonTimer -= dt;
            this.hp -= this.poisonDamage * dt;
            if (this.hp <= 0) this.alive = false;
            if (this.poisonTimer <= 0) this.hasPoison = false;
        }

        // Move toward player
        const dx = playerX - this.x;
        const dy = playerY - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0) {
            this.x += (dx / dist) * this.speed;
            this.y += (dy / dist) * this.speed;
            this.angle = Math.atan2(dy, dx);
        }
        this.wobble += dt * 5;
        this.hitFlash = Math.max(0, this.hitFlash - dt);
        this.stunFlash = Math.max(0, (this.stunFlash || 0) - dt);
    }

    draw(ctx) {
        const wobbleX = Math.sin(this.wobble) * 2;
        const wobbleY = Math.cos(this.wobble * 0.7) * 1.5;
        const drawX = this.x + wobbleX;
        const drawY = this.y + wobbleY;
        const drawSize = this.size + (Math.sin(this.wobble * 1.5) * 0.5);
        const drawFn = enemyDrawFns[this.type.toLowerCase()] || enemyDrawFns.caterpillar;
        const col = this.hitFlash > 0 ? '#ffffff' : this.color;
        const colDark = this.hitFlash > 0 ? '#ffcccc' : this.colorDark;

        // Hit flash glow
        if (this.hitFlash > 0) {
            ctx.fillStyle = `rgba(255,255,255,${this.hitFlash * 4})`;
            ctx.beginPath();
            ctx.arc(drawX, drawY, drawSize * 1.6, 0, Math.PI * 2);
            ctx.fill();
        }

        // Boss (Crown) visual dominance
        if (this.type === 'crown') {
            ctx.save();
            ctx.strokeStyle = `rgba(255,215,0,${0.3 + 0.25 * Math.sin(Date.now() / 500)})`;
            ctx.lineWidth = 3;
            ctx.shadowColor = 'rgba(255,215,0,0.3)';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(drawX, drawY, drawSize * 2.2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.restore();
            ctx.save();
            ctx.font = 'bold 11px sans-serif';
            ctx.fillStyle = '#ffd700';
            ctx.textAlign = 'center';
            ctx.fillText('Royal Caterpillar', drawX, drawY - drawSize - 10);
            ctx.restore();
        }

        // Stun flash indicator
        if (this.stunFlash > 0) {
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('💫', drawX, drawY - drawSize - 8);
        }

        drawFn(ctx, drawX, drawY, drawSize, this.angle, col, colDark);

        // HP bar
        if (this.hp < this.maxHp) {
            const barW = this.size * 2.5;
            const barH = 4;
            const barX = drawX - barW / 2;
            const barY = drawY - drawSize - 10;
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
            ctx.fillStyle = '#333';
            ctx.fillRect(barX, barY, barW, barH);
            const hpRatio = Math.max(0, this.hp / this.maxHp);
            ctx.fillStyle = hpRatio > 0.5 ? '#4caf50' : hpRatio > 0.25 ? '#ff9800' : '#f44336';
            ctx.fillRect(barX, barY, barW * hpRatio, barH);
        }

        // Poison indicator
        if (this.hasPoison) {
            ctx.fillStyle = '#27ae60';
            ctx.font = `${this.size}px Arial`;
            ctx.textAlign = 'center';
            ctx.fillText('☠', drawX, drawY - drawSize - 15);
        }
    }
}

export function getEnemyTypeForLevel(level) {
    const r = Math.random();
    if (level >= 12 && r < 0.02) return 'CROWN';
    if (level >= 8 && r < 0.15) return 'WEEVIL';
    if (level >= 5 && r < 0.35) return 'MOLE';
    if (r < 0.6) return 'CATERPILLAR';
    if (r < 0.85) return 'BEETLE';
    return 'SLUG';
}
