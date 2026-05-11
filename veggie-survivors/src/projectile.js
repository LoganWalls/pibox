export class Projectile {
    constructor(x, y, vx, vy, damage, pierce, size, color, weaponType, poisonDmg = 0, fireDmg = 0, isBomb = false, isHoming = false) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.speed = Math.sqrt(vx * vx + vy * vy);
        this.damage = damage;
        this.pierce = pierce;
        this.size = size;
        this.color = color;
        this.weaponType = weaponType;
        this.poisonDmg = poisonDmg;
        this.fireDmg = fireDmg;
        this.life = 3;
        this.hits = 0;
        this.isBomb = isBomb;
        this.isHoming = isHoming;
        this.trail = [];
        this.angle = Math.atan2(vy, vx);
    }

    draw(ctx, gameTime = 0) {
        // Trail with speed-based alpha and glow pulse
        const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        const speedAlpha = Math.min(0.6, 0.15 + speed * 0.02);
        for (let i = 0; i < this.trail.length; i++) {
            const t = this.trail[i];
            const glowPulse = 1 + 0.2 * Math.sin(gameTime * 8 + i);
            ctx.shadowBlur = this.size * glowPulse;
            const alpha = (i / this.trail.length) * speedAlpha;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = this.color;
            ctx.beginPath();
            ctx.arc(t.x, t.y, this.size * (i / this.trail.length), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;

        // Main projectile with glow pulse
        const glowPulse = 1 + 0.2 * Math.sin(gameTime * 8);
        ctx.shadowBlur = this.size * 2 * glowPulse;
        ctx.shadowColor = this.color;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Outer glow aura
        ctx.globalAlpha = 0.3 * glowPulse;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        // Inner highlight
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(this.x - this.size * 0.25, this.y - this.size * 0.25, this.size * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}
