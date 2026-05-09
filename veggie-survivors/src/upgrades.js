import { WEAPON_DEFS, MUTATION_DEFS, WEAPON_UPGRADES } from './consts.js';

let availableUpgrades = [];
let showUpgradeScreen = false;

export function generateUpgradeOptions(player) {
    availableUpgrades = [];
    const options = [];

    // Count how many weapons player has
    const weaponCount = Object.values(player.inventory).reduce((s, v) => s + (v > 0 ? 1 : 0), 0);

    // Add weapon upgrade options (level up existing weapons)
    const ownedWeapons = Object.entries(player.inventory)
        .filter(([id, lvl]) => lvl > 0)
        .map(([id, lvl]) => ({ type: 'weapon', id, level: lvl }));

    if (ownedWeapons.length > 0) {
        // Pick 1-2 weapons to upgrade
        const weaponOptions = shuffleArray([...ownedWeapons]).slice(0, 2);
        for (const w of weaponOptions) {
            options.push({
                type: 'weapon',
                id: w.id,
                name: `${WEAPON_DEFS[w.id].name} Lv.${w.level + 1}`,
                desc: `Upgrade to level ${w.level + 1}`,
                effect: { type: 'weaponUpgrade', weaponId: w.id, amount: 1 },
                rarity: 1,
            });
        }
    }

    // Add stat mutation options
    const statsToPick = Math.min(3, MUTATION_DEFS.length - (player.upgrades ? Object.keys(player.upgrades).length : 0));
    const availableStats = MUTATION_DEFS.filter(s => !player.upgrades || !player.upgrades[s] || player.upgrades[s] === 0);

    const shuffledStats = shuffleArray(availableStats).slice(0, statsToPick);
    for (const stat of shuffledStats) {
        const def = WEAPON_UPGRADES[stat];
        if (def) {
            options.push({
                type: 'mutation',
                stat,
                name: `${def.icon} ${def.name}+`,
                desc: `Increases damage/speed by 20%`,
                effect: { type: 'mutation', stat, amount: 1 },
                rarity: 2,
            });
        }
    }

    // Pick 3 random options
    const shuffled = shuffleArray(options);
    availableUpgrades = shuffled.slice(0, 3);

    // If we don't have 3 options, fill with basic ones
    while (availableUpgrades.length < 3) {
        const randomStat = MUTATION_DEFS[Math.floor(Math.random() * MUTATION_DEFS.length)];
        availableUpgrades.push({
            type: 'mutation',
            stat: randomStat,
            name: `${WEAPON_UPGRADES[randomStat].icon} ${WEAPON_UPGRADES[randomStat].name}+`,
            desc: `Increases stats by 15%`,
            effect: { type: 'mutation', stat: randomStat, amount: 1 },
            rarity: 3,
        });
    }

    return availableUpgrades;
}

export function applyUpgrade(upgrade) {
    // This is handled by the game loop, returns the effect to apply
    return upgrade.effect;
}

export function showLevelUpScreen() {
    showUpgradeScreen = true;
}

export function hideLevelUpScreen() {
    showUpgradeScreen = false;
}

export function isLevelUpScreenVisible() {
    return showUpgradeScreen;
}

export function getAvailableUpgrades() {
    return availableUpgrades;
}

function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
