import { Player } from './player.js';
import { Enemy, getEnemyTypeForLevel } from './enemy.js';
import { Weapon, updateWeapons, updateProjectiles, updateEnemies, updateXpGems, updateExplosions, updateParticles, spawnXpGem, spawnParticles, spawnDeathParticles, spawnHitSparks, spawnGemSparkle, spawnPlayerDeathParticles, spawnFloatingText, floatingTexts, updateBeams, setScore, projectiles, beamCollisions, xpGems, explosions, particleEffects, score, totalKills, enemies, ambientParticles, updateAmbientParticles, spawnAmbientParticles } from './weapons.js';
import { generateUpgradeOptions, isLevelUpScreenVisible, hideLevelUpScreen, getAvailableUpgrades, applyUpgrade } from './upgrades.js';
import { ENEMY_TYPES, XP_TABLE, ENVIRONMENTS, WORLD_SIZE, ENEMY_SPAWN_MARGIN, WEAPON_DEFS, SCREEN_SHAKE_INTENSITY, SCREEN_SHAKE_DURATION } from './consts.js';
import { Projectile } from './projectile.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game states
const STATE_MENU = 'menu';
const STATE_PLAYING = 'playing';
const STATE_LEVELUP = 'levelup';
const STATE_GAMEOVER = 'gameover';
let gameState = STATE_MENU;

// Canvas sizing
function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const displayWidth = Math.min(window.innerWidth - 40, 1200);
    const displayHeight = Math.min(window.innerHeight - 40, 800);
    canvas.style.width = displayWidth + 'px';
    canvas.style.height = displayHeight + 'px';
    canvas.width = Math.floor(displayWidth * dpr);
    canvas.height = Math.floor(displayHeight * dpr);
    ctx.scale(dpr, dpr);
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// Game state
let player;
let gameTime = 0;
let timer = 0;
let environmentIndex = 0;
let currentEnvironment = ENVIRONMENTS[0];
let spawnTimer = 0;
let spawnInterval = 2.0;
let selectedUpgradeIndex = -1;
let menuPulse = 0;
let menuFloat = 0;
let screenShake = 0;
let screenShakeIntensity = SCREEN_SHAKE_INTENSITY;
let groundPatternOffset = 0;
let spawnQueue = [];
let timeWarningsShown = {};
let levelUpPulse = 0;
let levelUpFlash = 0;
let explosionFlash = 0;
let damageFlash = 0;
let comboTimer = 0;
let comboCount = 0;
let comboMax = 0;
let killsThisRun = 0;
let highScore = parseInt(localStorage.getItem('veggieSurvivors_highScore') || '0');
let totalDeaths = 0;
let hpBarAnimValue = 1.0;

// Input handling
const keys = {};
const mouse = { x: 0, y: 0, clicked: false };

document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    // Level-up keyboard shortcuts (1, 2, 3)
    if (gameState === STATE_LEVELUP) {
        if (e.code === 'Digit1' || e.code === 'Numpad1') selectUpgrade(0);
        else if (e.code === 'Digit2' || e.code === 'Numpad2') selectUpgrade(1);
        else if (e.code === 'Digit3' || e.code === 'Numpad3') selectUpgrade(2);
        else return;
    }
    e.preventDefault();
});
document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});
canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.clicked = true;
});

// Touch controls for mobile
let touchId = null;
let touchStartX = 0;
let touchStartY = 0;

canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const touch = e.changedTouches[0];
    touchId = touch.identifier;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const touch of e.changedTouches) {
        if (touch.identifier === touchId) {
            const dx = touch.clientX - touchStartX;
            const dy = touch.clientY - touchStartY;
            const threshold = 10;
            keys['KeyW'] = dy < -threshold;
            keys['KeyS'] = dy > threshold;
            keys['KeyA'] = dx < -threshold;
            keys['KeyD'] = dx > threshold;
        }
    }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
    for (const touch of e.changedTouches) {
        if (touch.identifier === touchId) {
            touchId = null;
            keys['KeyW'] = false;
            keys['KeyS'] = false;
            keys['KeyA'] = false;
            keys['KeyD'] = false;
        }
    }
});

// Initialize game
function initGame() {
    player = new Player(WORLD_SIZE / 2, WORLD_SIZE / 2);
    player.weapons = [];
    player.inventory = {};
    player.upgrades = {};
    enemies.length = 0;
    projectiles.length = 0;
    beamCollisions.length = 0;
    xpGems.length = 0;
    explosions.length = 0;
    particleEffects.length = 0;
    spawnQueue.length = 0;
    screenShake = 0;
    gameTime = 0;
    timer = 0;
    spawnTimer = 0;
    spawnInterval = 2.0;
    setScore(0);
    killsThisRun = 0;
    spawnAmbientParticles();
    comboCount = 0;
    comboMax = 0;
    comboTimer = 0;
    levelUpFlash = 0;
    explosionFlash = 0;
    damageFlash = 0;
    hpBarAnimValue = 1.0;
    environmentIndex = 0;
    currentEnvironment = ENVIRONMENTS[0];
    selectedUpgradeIndex = -1;

    // Give starting weapon
    const peashooter = new Weapon('PEASHOOTER');
    peashooter.playerX = player.x;
    peashooter.playerY = player.y;
    player.weapons.push(peashooter);
    player.inventory['PEASHOOTER'] = 1;
}

// Start game
function startGame() {
    initGame();
    gameState = STATE_PLAYING;
}

// Handle level up
function handleLevelUp() {
    const options = generateUpgradeOptions(player);
    gameState = STATE_LEVELUP;
    selectedUpgradeIndex = -1;
    levelUpFlash = 0.35;
}

function selectUpgrade(index) {
    const options = getAvailableUpgrades();
    if (index < 0 || index >= options.length) return;

    const upgrade = options[index];
    const effect = applyUpgrade(upgrade);

    switch (effect.type) {
        case 'weaponUpgrade':
            const existingWeapon = player.weapons.find(w => w.id === WEAPON_DEFS[effect.weaponId].id);
            if (existingWeapon) {
                existingWeapon.level += 1;
                existingWeapon.damage *= 1.3;
                existingWeapon.currentCooldown = 0;
                player.inventory[effect.weaponId] = existingWeapon.level;
                // Floating "Level Up!" text
                spawnFloatingText(
                    existingWeapon.playerX,
                    existingWeapon.playerY - 40,
                    `${WEAPON_DEFS[effect.weaponId].name} ⬆`,
                    WEAPON_DEFS[effect.weaponId].color || '#ffd700',
                    16
                );
            }
            break;
        case 'mutation':
            player.upgrades[effect.stat] = (player.upgrades[effect.stat] || 0) + effect.amount;
            spawnFloatingText(
                player.x,
                player.y - 30,
                `${options[index].name} ⬆`,
                '#ffd700',
                14
            );
            break;
    }

    hideLevelUpScreen();
    gameState = STATE_PLAYING;
}

// Enemy spawning
function spawnEnemy() {
    const level = Math.floor(gameTime / 60) + 1;
    const type = getEnemyTypeForLevel(level);
    const def = ENEMY_TYPES[type];

    // Check max enemies per type on screen
    const typeCount = enemies.filter(e => e.type === type && e.alive).length;
    if (typeCount >= def.maxPerScreen) return;

    // Total enemy cap to prevent performance issues
    const totalAlive = enemies.filter(e => e.alive).length;
    if (totalAlive >= 80) return;

    // Spawn at edge of screen
    const angle = Math.random() * Math.PI * 2;
    const spawnDist = Math.max(canvas.width, canvas.height) / 2 + ENEMY_SPAWN_MARGIN + 50;
    const x = player.x + Math.cos(angle) * spawnDist;
    const y = player.y + Math.sin(angle) * spawnDist;

    // Clamp to world
    const clampedX = Math.max(def.size, Math.min(WORLD_SIZE - def.size, x));
    const clampedY = Math.max(def.size, Math.min(WORLD_SIZE - def.size, y));

    enemies.push(new Enemy(clampedX, clampedY, type, level));
}

// Timer display
function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// Update
let lastTime = 0;
function update(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    switch (gameState) {
        case STATE_MENU:
            menuPulse += dt * 2;
            menuFloat += dt;
            break;

        case STATE_PLAYING:
            gameTime += dt;
            timer += dt;
            groundPatternOffset += dt * 20;
            updateAmbientParticles(dt);

            // Smooth HP bar transition
            const targetHpRatio = player.hp / player.maxHealth;
            hpBarAnimValue += (targetHpRatio - hpBarAnimValue) * 0.1;

            // Combo timer decay
            if (comboTimer > 0) {
                comboTimer -= dt;
                if (comboTimer <= 0) {
                    comboCount = 0;
                }
            }

            // Environment transitions
            if (gameTime >= 180 && environmentIndex < 1) {
                environmentIndex = 1;
                currentEnvironment = ENVIRONMENTS[1];
            } else if (gameTime >= 360 && environmentIndex < 2) {
                environmentIndex = 2;
                currentEnvironment = ENVIRONMENTS[2];
            }

            // Spawn queued enemies first
            while (spawnQueue.length > 0) {
                spawnEnemy();
                spawnQueue.shift();
            }

            // Spawn enemies
            const level = Math.floor(gameTime / 60) + 1;
            spawnInterval = Math.max(0.2, 2.0 - level * 0.15);
            spawnTimer -= dt;
            if (spawnTimer <= 0) {
                spawnEnemy();
                spawnTimer = spawnInterval;
                // Queue extra enemies at higher levels (avoid setTimeout)
                for (let i = 0; i < Math.min(level - 1, 5); i++) {
                    spawnQueue.push(i);
                }
            }

            // Update player
            player.update(dt, keys);
            for (const w of player.weapons) {
                w.playerX = player.x;
                w.playerY = player.y;
            }

            // Update weapons
            updateWeapons(dt, player);

            // Update enemies
            const enemyKills = updateEnemies(dt, player);
            if (enemyKills > 0) {
                killsThisRun += enemyKills;
                comboCount += enemyKills;
                comboTimer = 3;
                comboMax = Math.max(comboMax, comboCount);
            }

            // Screen shake from player taking damage
            if (player.hurtFlash > 0.2 && screenShake <= 0) {
                screenShake = 0.15;
                damageFlash = 0.3;
            }

            // Update projectiles
            updateProjectiles(dt);

            // Update beams
            updateBeams(dt);

            // Update XP gems
            updateXpGems(dt, player);

            // Update particles
            updateParticles(dt);

            // Update explosions
            updateExplosions(dt);

            // Screen shake from explosions
            if (explosions.length > 0 && screenShake <= 0) {
                screenShake = SCREEN_SHAKE_DURATION;
                explosionFlash = 0.12;
            }

            // Time warnings at 1:00, 2:00, 3:00
            const warningKey = Math.floor(gameTime / 60);
            if (warningKey > 0 && !timeWarningsShown[warningKey] && gameTime % 60 < dt * 2) {
                timeWarningsShown[warningKey] = true;
                // Brief screen flash for time warning
                screenShake = 0.1;
            }

            // Level up screen pulse
            if (gameState === STATE_LEVELUP) {
                levelUpPulse += dt * 5;
            }

            // Check level up
            if (player.alive && player.xp >= player.xpToNextLevel) {
                levelUpPulse = 0;
                handleLevelUp();
            }

            // Check game over
            if (!player.alive) {
                if (player.deathAnimTimer === undefined || player.deathAnimTimer <= 0) {
                    player.deathAnimTimer = 0.8;
                    player.isDead = true;
                }
                player.deathAnimTimer -= dt;
                if (player.deathAnimTimer <= 0) {
                    spawnPlayerDeathParticles(player.x, player.y);
                    totalDeaths++;
                    if (score > highScore) {
                        highScore = score;
                        localStorage.setItem('veggieSurvivors_highScore', highScore.toString());
                    }
                    gameState = STATE_GAMEOVER;
                }
            }
            break;

        case STATE_LEVELUP:
            // Just waiting for input
            break;

        case STATE_GAMEOVER:
            // Display game over screen
            break;
    }

    // Draw
    draw();

    // Clear mouse click
    mouse.clicked = false;

    requestAnimationFrame(update);
}

// Draw
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    switch (gameState) {
        case STATE_MENU:
            drawMenu();
            break;
        case STATE_PLAYING:
        case STATE_LEVELUP:
            drawGame();
            if (gameState === STATE_LEVELUP) drawLevelUpScreen();
            break;
        case STATE_GAMEOVER:
            drawGame();
            drawGameOver();
            break;
    }
}

function drawMenu() {
    const { bg, bgDark, grid, trees, grass } = currentEnvironment;

    // Background
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Decorative pattern
    ctx.fillStyle = bgDark;
    for (let i = 0; i < 30; i++) {
        const x = ((i * 137.5 + menuFloat * 10) % (canvas.width + 100)) - 50;
        const y = ((i * 97.3 + menuFloat * 5) % (canvas.height + 100)) - 50;
        ctx.beginPath();
        ctx.arc(x, y, 20 + Math.sin(menuPulse + i) * 5, 0, Math.PI * 2);
        ctx.fill();
    }

    // Title
    const titleY = canvas.height * 0.3;
    ctx.save();
    ctx.translate(canvas.width / 2, titleY);

    // Title shadow
    ctx.fillStyle = '#000';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🥕 Veggie Survivors 🥕', 2, 3);

    // Title gradient
    const grad = ctx.createLinearGradient(-200, -30, 200, 30);
    grad.addColorStop(0, '#ff8c00');
    grad.addColorStop(0.5, '#ffd700');
    grad.addColorStop(1, '#ff8c00');
    ctx.fillStyle = grad;
    ctx.fillText('🥕 Veggie Survivors 🥕', 0, 0);

    ctx.restore();

    // Subtitle
    ctx.fillStyle = '#8bc34a';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A brave carrot battles an army of garden pests!', canvas.width / 2, titleY + 60);

    // Carrot animation
    const carrotY = titleY + 120 + Math.sin(menuFloat * 2) * 10;
    ctx.save();
    ctx.translate(canvas.width / 2, carrotY);
    ctx.scale(3, 3);
    // Simple carrot
    ctx.fillStyle = '#ff8c00';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(6, -2, 4, 6);
    ctx.quadraticCurveTo(2, 10, 0, 11);
    ctx.quadraticCurveTo(-2, 10, -4, 6);
    ctx.quadraticCurveTo(-6, -2, 0, -8);
    ctx.fill();
    ctx.fillStyle = '#4caf50';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(-3, -14, -4, -16);
    ctx.quadraticCurveTo(-1, -12, 0, -8);
    ctx.fill();
    ctx.restore();

    // Instructions
    ctx.fillStyle = '#aaa';
    ctx.font = '14px sans-serif';
    ctx.fillText('WASD / Arrow Keys to move  |  Weapons fire automatically', canvas.width / 2, canvas.height * 0.88);

    // Play button
    const btnW = 160, btnH = 44;
    const btnX = canvas.width / 2 - btnW / 2;
    const btnY = canvas.height / 2 - btnH / 2 + 40;
    const isHover = mouse.x > btnX && mouse.x < btnX + btnW && mouse.y > btnY && mouse.y < btnY + btnH;
    ctx.fillStyle = isHover ? '#5a9e6f' : '#3d7a52';
    ctx.strokeStyle = '#7dce82';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PLAY', canvas.width / 2, canvas.height / 2 + 9);

    // Handle click - only inside button
    if (mouse.clicked && mouse.x > btnX && mouse.x < btnX + btnW && mouse.y > btnY && mouse.y < btnY + btnH) {
        startGame();
    }
}

function drawGame() {
    const env = currentEnvironment;

    // Screen shake
    ctx.save();
    if (screenShake > 0) {
        screenShake -= 0.016;
        const sx = (Math.random() - 0.5) * screenShakeIntensity * 2;
        const sy = (Math.random() - 0.5) * screenShakeIntensity * 2;
        ctx.translate(sx, sy);
    }

    // Camera
    const camX = player.x - canvas.width / 2;
    const camY = player.y - canvas.height / 2;

    ctx.save();
    ctx.translate(-camX, -camY);

    // Background
    ctx.fillStyle = env.bg;
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    // Ground texture (only visible region)
    ctx.fillStyle = env.bgDark;
    const gridSize = 60;
    const startX = Math.max(0, Math.floor(camX / gridSize) * gridSize);
    const endX = Math.min(WORLD_SIZE, camX + canvas.width + gridSize);
    const startY = Math.max(0, Math.floor(camY / gridSize) * gridSize);
    const endY = Math.min(WORLD_SIZE, camY + canvas.height + gridSize);
    for (let x = startX; x < endX; x += gridSize) {
        for (let y = startY; y < endY; y += gridSize) {
            if ((Math.floor(x / gridSize) + Math.floor(y / gridSize)) % 2 === 0) {
                ctx.fillRect(x + 1, y + 1, gridSize - 2, gridSize - 2);
            }
        }
    }

    // Decorative elements
    ctx.fillStyle = env.grass;
    for (let i = 0; i < 50; i++) {
        const gx = (i * 197 + groundPatternOffset) % WORLD_SIZE;
        const gy = (i * 311) % WORLD_SIZE;
        ctx.beginPath();
        ctx.arc(gx, gy, 8 + Math.sin(i) * 3, 0, Math.PI * 2);
        ctx.fill();
    }

    // Trees
    ctx.fillStyle = env.trees;
    for (let i = 0; i < 20; i++) {
        const tx = (i * 431) % WORLD_SIZE;
        const ty = (i * 617) % WORLD_SIZE;
        // Trunk
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(tx - 3, ty - 2, 6, 12);
        // Canopy
        ctx.fillStyle = env.trees;
        ctx.beginPath();
        ctx.arc(tx, ty - 6, 12, 0, Math.PI * 2);
        ctx.fill();
    }

    // Grid
    ctx.strokeStyle = env.grid;
    ctx.lineWidth = 1;
    const gridStartX = Math.floor(camX / gridSize) * gridSize;
    const gridStartY = Math.floor(camY / gridSize) * gridSize;
    for (let x = gridStartX; x < camX + canvas.width + gridSize; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, camY);
        ctx.lineTo(x, camY + canvas.height);
        ctx.stroke();
    }
    for (let y = gridStartY; y < camY + canvas.height + gridSize; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(camX, y);
        ctx.lineTo(camX + canvas.width, y);
        ctx.stroke();
    }

    // XP Gems
    for (const gem of xpGems) {
        if (!gem.alive) continue;
        const screenX = gem.x - camX;
        const screenY = gem.y - camY;
        if (screenX < -20 || screenX > canvas.width + 20 || screenY < -20 || screenY > canvas.height + 20) continue;

        ctx.save();
        ctx.translate(gem.x, gem.y);
        ctx.rotate(gem.angle);
        // Star shape
        ctx.fillStyle = gem.value > 30 ? '#ffd700' : '#5dade2';
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
            const angle = (i * Math.PI * 2) / 5 - Math.PI / 2;
            const outerX = Math.cos(angle) * gem.size;
            const outerY = Math.sin(angle) * gem.size;
            const innerAngle = angle + Math.PI / 5;
            const innerX = Math.cos(innerAngle) * gem.size * 0.4;
            const innerY = Math.sin(innerAngle) * gem.size * 0.4;
            if (i === 0) ctx.moveTo(outerX, outerY);
            else ctx.lineTo(outerX, outerY);
            ctx.lineTo(innerX, innerY);
        }
        ctx.closePath();
        ctx.fill();
        // Glow
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(0, 0, gem.size * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // Explosions
    for (const exp of explosions) {
        const alpha = exp.life / exp.maxLife;
        ctx.fillStyle = `rgba(255,100,50,${alpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(exp.x, exp.y, exp.radius * (1 + (1 - alpha) * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,200,50,${alpha})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(exp.x, exp.y, exp.radius * (1 - alpha * 0.3), 0, Math.PI * 2);
        ctx.stroke();
    }

    // Enemies
    for (const e of enemies) {
        const screenX = e.x - camX;
        const screenY = e.y - camY;
        if (screenX < -50 || screenX > canvas.width + 50 || screenY < -50 || screenY > canvas.height + 50) continue;
        e.draw(ctx);
    }

    // Particles
    for (const p of particleEffects) {
        if (p.life <= 0) continue;
        const alpha = p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        if (p.type === 'dot') {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
            ctx.fill();
        } else if (p.type === 'circle') {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    // Spinach beam with pulse
    for (const beam of beamCollisions) {
        const alpha = beam.life / 0.2;
        const pulseWidth = beam.width + Math.sin(gameTime * 15) * 2;
        ctx.save();
        ctx.translate(beam.x, beam.y);
        ctx.rotate(beam.angle);
        ctx.fillStyle = `rgba(0,230,118,${alpha * 0.6})`;
        ctx.fillRect(0, -pulseWidth / 2, beam.length, pulseWidth);
        ctx.fillStyle = `rgba(200,255,200,${alpha * 0.4})`;
        ctx.fillRect(0, -pulseWidth / 4, beam.length, pulseWidth / 2);
        ctx.restore();
    }

    // Floating damage numbers
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
            floatingTexts.splice(i, 1);
            continue;
        }
        const alpha = ft.life / ft.maxLife;
        ft.y += ft.vy * dt;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ft.color;
        ctx.font = `bold ${ft.size}px sans-serif`;
        ctx.textAlign = 'center';
        // Shadow for readability
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    // Projectiles
    for (const p of projectiles) {
        const screenX = p.x - camX;
        const screenY = p.y - camY;
        if (screenX < -20 || screenX > canvas.width + 20 || screenY < -20 || screenY > canvas.height + 20) continue;
        p.draw(ctx);
    }

    // Player
    if (player.alive) {
        // Weapon effects under player
        for (const w of player.weapons) {
            w.playerX = player.x;
            w.playerY = player.y;
            w.draw(ctx);
        }
        player.draw(ctx);
    }

    // World border
    ctx.strokeStyle = 'rgba(255,0,0,0.3)';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    // Ambient world particles
    ctx.save();
    for (const p of ambientParticles) {
        const screenX = p.x - camX;
        const screenY = p.y - camY;
        if (screenX >= -20 && screenX <= canvas.width + 20 && screenY >= -20 && screenY <= canvas.height + 20) {
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(screenX, screenY, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();

    ctx.restore(); // camera
    ctx.restore(); // screen shake

    // Damage flash overlay (red tint)
    if (damageFlash > 0) {
        const flashAlpha = damageFlash * 0.35;
        ctx.fillStyle = `rgba(255,30,30,${flashAlpha})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        damageFlash -= dt;
    }

    // Explosion flash overlay (white/golden burst)
    if (explosionFlash > 0) {
        ctx.fillStyle = `rgba(255,240,180,${explosionFlash})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        explosionFlash -= dt * 2;
    }

    // Draw UI
    drawUI();
}

function drawUI() {
    const padding = 15;

    // Timer
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(canvas.width / 2 - 50, padding - 5, 100, 30);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(formatTime(timer), canvas.width / 2, padding + 16);

    // Combo counter
    if (comboCount > 1 && comboTimer > 0) {
        const comboAlpha = Math.min(1, comboTimer);
        ctx.save();
        ctx.globalAlpha = comboAlpha;
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${comboCount}x Combo`, canvas.width / 2 + 70, padding + 16);
        // Combo timer bar
        const barW = 40;
        const barH = 3;
        const comboBarX = canvas.width / 2 + 70 - barW / 2;
        const comboBarY = padding + 24;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(comboBarX, comboBarY, barW, barH);
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(comboBarX, comboBarY, barW * (comboTimer / 3), barH);
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    // Kills display
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(canvas.width / 2 - 25, padding + 28, 50, 18);
    ctx.fillStyle = '#aaa';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`☠ ${totalKills}`, canvas.width / 2, padding + 40);

    // Time warning text at 1:00, 2:00, 3:00
    const warningMin = Math.floor(timer / 60);
    if (warningMin > 0 && timer % 60 < 1) {
        ctx.save();
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.8;
        ctx.fillText(`⚠ ${warningMin} minute${warningMin > 1 ? 's' : ''} survived! ⚠`, canvas.width / 2, canvas.height / 2);
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    // Level (with glow)
    ctx.save();
    const levelGlow = Math.sin(gameTime * 3) * 0.3 + 0.7;
    ctx.shadowColor = '#e74c3c';
    ctx.shadowBlur = 8 * levelGlow;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(padding - 5, padding - 5, 80, 30);
    ctx.fillStyle = '#e74c3c';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Lv.${player.level}`, padding + 5, padding + 18);
    ctx.shadowBlur = 0;
    ctx.restore();

    // Enemy count display
    const aliveCount = enemies.filter(e => e.alive).length;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(padding - 5, canvas.height - 65, 60, 22);
    ctx.fillStyle = '#aaa';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Enemies: ${aliveCount}`, padding + 5, canvas.height - 50);

    // Score (more prominent)
    ctx.save();
    ctx.shadowColor = '#f1c40f';
    ctx.shadowBlur = 4;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(canvas.width - 110, padding - 5, 110, 25);
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${score}`, canvas.width - 20, padding + 15);
    ctx.shadowBlur = 0;
    ctx.restore();

    // HP Bar with gradient
    const hpBarX = padding;
    const hpBarY = canvas.height - 35;
    const hpBarW = 200;
    const hpBarH = 16;
    const hpRatio = hpBarAnimValue;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(hpBarX - 2, hpBarY - 2, hpBarW + 4, hpBarH + 4);
    ctx.fillStyle = '#333';
    ctx.fillRect(hpBarX, hpBarY, hpBarW, hpBarH);
    // Gradient fill based on HP ratio
    const hpFillW = hpBarW * hpRatio;
    const hpGrad = ctx.createLinearGradient(hpBarX, 0, hpBarX + hpFillW, 0);
    if (hpRatio > 0.5) {
        hpGrad.addColorStop(0, '#27ae60');
        hpGrad.addColorStop(1, '#2ecc71');
    } else if (hpRatio > 0.25) {
        hpGrad.addColorStop(0, '#f39c12');
        hpGrad.addColorStop(1, '#f1c40f');
    } else {
        hpGrad.addColorStop(0, '#e74c3c');
        hpGrad.addColorStop(1, '#ff6b6b');
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(hpBarX, hpBarY, hpFillW, hpBarH);
    // Border highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hpBarX, hpBarY, hpFillW, hpBarH);
    // Regen indicator
    if (player.regenTimer >= 3) {
        ctx.fillStyle = '#4eff4e';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('💚', hpBarX - 24, hpBarY + 13);
    }

    ctx.fillStyle = '#fff';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.floor(player.hp)}/${player.maxHealth}`, hpBarX + hpBarW / 2, hpBarY + 12);
    ctx.fillStyle = '#aaa';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('HP', hpBarX - 22, hpBarY + 12);

    // XP Bar with glow when near level up
    const xpBarX = padding;
    const xpBarY = canvas.height - 15;
    const xpBarW = 200;
    const xpBarH = 8;
    const xpRatio = player.xp / player.xpToNextLevel;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(xpBarX - 1, xpBarY - 1, xpBarW + 2, xpBarH + 2);
    ctx.fillStyle = '#333';
    ctx.fillRect(xpBarX, xpBarY, xpBarW, xpBarH);
    if (xpRatio > 0.9) {
        // Glow when near level up
        ctx.save();
        ctx.shadowColor = '#3498db';
        ctx.shadowBlur = 6 + Math.sin(gameTime * 5) * 3;
        ctx.fillStyle = '#5dade2';
        ctx.fillRect(xpBarX, xpBarY, xpBarW * xpRatio, xpBarH);
        ctx.shadowBlur = 0;
        ctx.restore();
    } else {
        ctx.fillStyle = '#3498db';
        ctx.fillRect(xpBarX, xpBarY, xpBarW * xpRatio, xpBarH);
    }

    // Weapon indicators with cooldown visual
    const weaponBarY = canvas.height - 55;
    let weaponStartX = canvas.width / 2 - (Object.keys(player.inventory).length * 35) / 2 + 15;
    for (const [weaponId, level] of Object.entries(player.inventory)) {
        if (level === 0) continue;
        const def = WEAPON_DEFS[weaponId];
        if (!def) continue;
        const wx = weaponStartX;
        const wy = weaponBarY;

        // Background
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.roundRect(wx, wy, 30, 30, 5);
        ctx.fill();

        // Cooldown overlay bar
        const weapon = player.weapons.find(w => w.id === def.id);
        if (weapon && weapon._cdProgress !== undefined) {
            const cdRatio = weapon._cdProgress;
            if (cdRatio > 0) {
                ctx.fillStyle = 'rgba(0,0,0,0.5)';
                ctx.fillRect(wx + 2, wy + 2, (30 - 4) * cdRatio, 30 - 4);
            }
        }

        // Emoji
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(def.name.split(' ')[0], wx + 15, wy + 20);

        // Level
        ctx.fillStyle = '#f1c40f';
        ctx.font = '8px sans-serif';
        ctx.fillText(`Lv.${level}`, wx + 15, wy + 5);

        weaponStartX += 35;
    }

    // World border indicators
    const margin = 5;
    ctx.strokeStyle = 'rgba(255,0,0,0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(margin, margin, canvas.width - margin * 2, canvas.height - margin * 2);

    // Off-screen enemy arrows
    ctx.save();
    const arrowPadding = 15;
    const arrowSize = 8;
    ctx.fillStyle = 'rgba(255,100,100,0.7)';
    for (const e of enemies) {
        if (!e.alive) continue;
        const screenX = e.x - camX;
        const screenY = e.y - camY;
        // Only draw arrows for enemies significantly outside the camera
        if (screenX > -50 && screenX < canvas.width + 50 && screenY > -50 && screenY < canvas.height + 50) continue;

        // Calculate angle from player to enemy
        const angle = Math.atan2(e.y - player.y, e.x - player.x);

        // Position arrow at the edge
        let ax, ay;
        const edgeDist = 25;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);

        // Determine which edge to place the arrow on
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        const halfW = canvas.width / 2;
        const halfH = canvas.height / 2;

        if (absDx / halfW > absDy / halfH) {
            // Horizontal edge
            ax = player.x > canvas.width / 2 ? canvas.width - arrowPadding : arrowPadding;
            ay = canvas.height / 2 + (dy / halfH) * halfH * 0.7;
            ay = Math.max(arrowPadding + arrowSize, Math.min(canvas.height - arrowPadding - arrowSize, ay));
        } else {
            // Vertical edge
            ax = canvas.width / 2 + (dx / halfW) * halfW * 0.7;
            ax = Math.max(arrowPadding + arrowSize, Math.min(canvas.width - arrowPadding - arrowSize, ax));
            ay = player.y > canvas.height / 2 ? canvas.height - arrowPadding : arrowPadding;
        }

        // Draw arrow pointing toward enemy
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(arrowSize, 0);
        ctx.lineTo(-arrowSize / 2, -arrowSize / 2);
        ctx.lineTo(-arrowSize / 2, arrowSize / 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}

function drawLevelUpScreen() {
    // Level-up golden flash
    if (levelUpFlash > 0) {
        const alpha = levelUpFlash;
        ctx.fillStyle = `rgba(255,215,0,${alpha})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        levelUpFlash -= 0.016;
    }

    // Overlay
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Title
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎉 Level Up! 🎉', canvas.width / 2, canvas.height / 2 - 140);

    ctx.fillStyle = '#fff';
    ctx.font = '18px sans-serif';
    ctx.fillText(`Choose your upgrade (Level ${player.level})`, canvas.width / 2, canvas.height / 2 - 105);

    // Options
    const options = getAvailableUpgrades();
    const cardW = 220;
    const cardH = 180;
    const gap = 20;
    const totalW = options.length * cardW + (options.length - 1) * gap;
    const startX = canvas.width / 2 - totalW / 2;

    for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const x = startX + i * (cardW + gap);
        const y = canvas.height / 2 - 80;

        // Card background
        const isSelected = mouse.x >= x && mouse.x <= x + cardW && mouse.y >= y && mouse.y <= y + cardH;
        ctx.fillStyle = isSelected ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, cardH, 10);
        ctx.fill();

        ctx.strokeStyle = isSelected ? '#ffd700' : 'rgba(255,255,255,0.2)';
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.stroke();

        // Option number
        ctx.fillStyle = '#888';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${i + 1}`, x + 10, y + 22);

        // Name
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(opt.name, x + 30, y + 22);

        // Desc
        ctx.fillStyle = '#aaa';
        ctx.font = '12px sans-serif';
        const lines = wrapText(opt.desc, cardW - 20);
        for (let j = 0; j < lines.length; j++) {
            ctx.fillText(lines[j], x + 10, y + 48 + j * 16);
        }

        // Rarity glow
        if (opt.rarity === 1) {
            ctx.fillStyle = 'rgba(46,204,113,0.1)';
            ctx.beginPath();
            ctx.roundRect(x, y, cardW, cardH, 10);
            ctx.fill();
        }
    }

    // Click handling
    if (mouse.clicked) {
        for (let i = 0; i < options.length; i++) {
            const x = startX + i * (cardW + gap);
            const y = canvas.height / 2 - 80;
            if (mouse.x >= x && mouse.x <= x + cardW && mouse.y >= y && mouse.y <= y + cardH) {
                selectUpgrade(i);
                return;
            }
        }
    }
}

function wrapText(text, maxWidth) {
    const words = text.split(' ');
    const lines = [];
    let currentLine = '';
    for (const word of words) {
        const test = currentLine ? currentLine + ' ' + word : word;
        if (ctx.measureText(test).width > maxWidth && currentLine) {
            lines.push(currentLine);
            currentLine = word;
        } else {
            currentLine = test;
        }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
}

function drawGameOver() {
    // Overlay
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Game over text
    ctx.fillStyle = '#e74c3c';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('💀 Game Over 💀', canvas.width / 2, canvas.height / 2 - 80);

    // Stats
    ctx.fillStyle = '#fff';
    ctx.font = '22px sans-serif';
    ctx.fillText(`Score: ${score}`, canvas.width / 2, canvas.height / 2 - 20);

    ctx.fillStyle = '#aaa';
    ctx.font = '18px sans-serif';
    ctx.fillText(`Level: ${player.level}  |  Time: ${formatTime(timer)}`, canvas.width / 2, canvas.height / 2 + 20);

    // Stats breakdown
    ctx.fillStyle = '#888';
    ctx.font = '14px sans-serif';
    const weaponStr = Object.entries(player.inventory)
        .filter(([_, lvl]) => lvl > 0)
        .map(([id, lvl]) => `${WEAPON_DEFS[id]?.name || id} Lv.${lvl}`)
        .join(', ') || 'None';
    ctx.fillText(`Weapons: ${weaponStr}`, canvas.width / 2, canvas.height / 2 + 60);

    // Death details
    ctx.fillStyle = '#aaa';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Time: ${formatTime(timer)}`, canvas.width / 2, canvas.height / 2 + 100);
    ctx.fillText(`Level: ${player.level}`, canvas.width / 2, canvas.height / 2 + 118);
    ctx.fillText(`Kills: ${killsThisRun}`, canvas.width / 2, canvas.height / 2 + 136);

    // Restart prompt
    const blink = Math.sin(menuPulse * 3) > 0;
    if (blink) {
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('Click to restart', canvas.width / 2, canvas.height / 2 + 170);
    }

    if (mouse.clicked) {
        startGame();
    }

    // High score + deaths
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Best: ${highScore}`, canvas.width / 2, canvas.height / 2 + 190);
    ctx.fillStyle = '#aaa';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Deaths: ${totalDeaths}`, canvas.width / 2, canvas.height / 2 + 212);
}

// Initialize and start
canvas.width = Math.min(window.innerWidth - 40, 1200);
canvas.height = Math.min(window.innerHeight - 40, 800);
initGame();
requestAnimationFrame(update);

// Make canvas responsive
window.addEventListener('resize', () => {
    canvas.width = Math.min(window.innerWidth - 40, 1200);
    canvas.height = Math.min(window.innerHeight - 40, 800);
});
