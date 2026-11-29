/**
 * White Elephant Arena — Big Screen Stage Controller
 */

let gameCode = 'SANTA26';
let currentGame = null;
let currentPlayers = [];
let questions = [];
let renderedSwapIds = new Set();

document.addEventListener('DOMContentLoaded', async () => {
    initBoxGrid();
    await loadInitialState();
    listenToUpdates();
    
    // Fallback sync loop every 800ms to guarantee fresh state on projector
    setInterval(async () => {
        const pList = await window.arenaBackend.getPlayers(gameCode);
        if (JSON.stringify(pList) !== JSON.stringify(currentPlayers)) {
            currentPlayers = pList;
            updateStageHeader();
            renderBoxOwnership();
        }
        const g = await window.arenaBackend.getGame(gameCode);
        if (g && (!currentGame || g.status !== currentGame.status || g.current_round !== currentGame.current_round)) {
            currentGame = g;
            updateStageHeader();
            applyPhase(g.status);
        }
        if (currentGame && currentGame.status === 'ROUND_SWAP') {
            await updateHeistMetrics();
        }
    }, 800);
});

function initBoxGrid(totalBoxes = 100) {
    const grid = document.getElementById('stage-box-grid');
    grid.innerHTML = '';
    for (let i = 1; i <= totalBoxes; i++) {
        const slot = document.createElement('div');
        slot.className = 'box-slot';
        slot.id = 'box-slot-' + i;
        slot.innerHTML = `<span class="slot-num">#${i}</span><span class="slot-player"></span>`;
        grid.appendChild(slot);
    }
}

async function loadInitialState() {
    currentGame = await window.arenaBackend.getGame(gameCode) || {
        code: gameCode,
        title: 'Holiday Mega White Elephant Heist',
        status: 'CLAIMING',
        current_round: 0,
        total_rounds: 3
    };

    questions = await window.arenaBackend.getQuestions(gameCode);
    currentPlayers = await window.arenaBackend.getPlayers(gameCode);

    updateStageHeader();
    renderBoxOwnership();
    applyPhase(currentGame.status);
}

function updateStageHeader() {
    if (!currentGame) return;
    document.getElementById('stage-event-title').textContent = currentGame.title || 'White Elephant Arena';
    document.getElementById('stage-room-pin').textContent = currentGame.code || 'SANTA26';
    document.getElementById('stage-player-count').textContent = currentPlayers.length;
    document.getElementById('stage-round-num').textContent = `${currentGame.current_round || 0} / ${currentGame.total_rounds || 3}`;
}

function renderBoxOwnership() {
    document.querySelectorAll('.box-slot').forEach(s => {
        s.classList.remove('claimed');
        s.querySelector('.slot-player').textContent = '';
    });

    let claimedCount = 0;
    currentPlayers.forEach(p => {
        if (p.box_no) {
            claimedCount++;
            const slot = document.getElementById('box-slot-' + p.box_no);
            if (slot) {
                slot.classList.add('claimed');
                slot.querySelector('.slot-player').textContent = p.name;
            }
        }
    });

    document.getElementById('boxes-claimed-count').textContent = claimedCount;
    document.getElementById('stage-player-count').textContent = currentPlayers.length;
}

function applyPhase(phase) {
    document.querySelectorAll('.stage-view').forEach(v => v.classList.remove('active'));

    switch (phase) {
        case 'SETUP':
        case 'CLAIMING':
            document.getElementById('view-lobby').classList.add('active');
            renderedSwapIds.clear();
            const initSwapCount = document.getElementById('metric-swap-count');
            if (initSwapCount) initSwapCount.textContent = '0';
            break;
        case 'ROUND_QUIZ':
            document.getElementById('view-quiz').classList.add('active');
            displayActiveQuiz();
            break;
        case 'ROUND_LEADERBOARD':
            document.getElementById('view-leaderboard').classList.add('active');
            displayLeaderboard();
            break;
        case 'ROUND_SWAP':
            document.getElementById('view-swap').classList.add('active');
            startSwapTimer(90);
            checkRadarSponsorClue();
            updateHeistMetrics();
            break;
        case 'CHAOS_WHEEL':
            document.getElementById('view-chaos').classList.add('active');
            triggerChaosWheelSpin();
            break;
        case 'REVEAL':
            document.getElementById('view-reveal').classList.add('active');
            triggerRevealCountdown();
            break;
        default:
            document.getElementById('view-lobby').classList.add('active');
    }
}

async function displayActiveQuiz() {
    questions = await window.arenaBackend.getQuestions(gameCode);
    const roundIdx = (currentGame && currentGame.current_round ? currentGame.current_round - 1 : 0);
    const q = (questions && questions[roundIdx]) ? questions[roundIdx] : {
        prompt: "What is the most ordered beverage or snack in our office this year?",
        question_type: 'trivia',
        options: ["Cold Brew / Filter Coffee", "Masala Chai", "Green Tea", "Energy Drinks"]
    };

    const isSpeedTap = (q.question_type === 'speed_tap');
    const triviaContainer = document.getElementById('stage-trivia-container');
    const frenzyArena = document.getElementById('stage-speed-tap-arena');

    if (isSpeedTap) {
        if (triviaContainer) triviaContainer.style.display = 'none';
        if (frenzyArena) frenzyArena.style.display = 'block';
        document.getElementById('quiz-round-tag').textContent = `ROUND ${currentGame.current_round || 3}: SPEED BUZZER`;
    } else {
        if (triviaContainer) triviaContainer.style.display = 'block';
        if (frenzyArena) frenzyArena.style.display = 'none';
        document.getElementById('quiz-round-tag').textContent = `ROUND ${currentGame.current_round || 1}: TRIVIA`;
        document.getElementById('quiz-prompt-text').textContent = q.prompt;

        const optGrid = document.getElementById('quiz-options-grid');
        optGrid.innerHTML = '';
        const letters = ['A', 'B', 'C', 'D'];
        (q.options || []).forEach((opt, idx) => {
            const div = document.createElement('div');
            div.className = 'quiz-opt';
            div.innerHTML = `
                <span class="quiz-opt-letter letter-${letters[idx]}">${letters[idx]}</span>
                <span class="quiz-opt-text">${opt}</span>
            `;
            optGrid.appendChild(div);
        });
    }

    let timeLeft = (currentGame && currentGame.quiz_duration) || q.duration_seconds || 10;
    const timerElem = document.getElementById('quiz-countdown');
    const revealBanner = document.getElementById('quiz-revealed-banner');
    if (revealBanner) revealBanner.style.display = 'none';

    timerElem.textContent = timeLeft + 's';
    if (window.stageQuizInterval) clearInterval(window.stageQuizInterval);
    window.stageQuizInterval = setInterval(() => {
        timeLeft--;
        timerElem.textContent = timeLeft + 's';
        if (timeLeft <= 0) {
            clearInterval(window.stageQuizInterval);
            if (!isSpeedTap) {
                // Reveal correct answer on stage
                const correctIdx = q.correct_option || 0;
                const optCards = document.querySelectorAll('.quiz-opt');
                if (optCards[correctIdx]) {
                    optCards[correctIdx].classList.add('correct-reveal');
                }
                if (revealBanner) revealBanner.style.display = 'inline-block';
            }
        }
    }, 1000);
}

async function displayLeaderboard() {
    currentPlayers = await window.arenaBackend.getPlayers(gameCode);
    const podium = document.getElementById('leaderboard-podium');
    podium.innerHTML = '';

    const sorted = [...currentPlayers].sort((a,b) => (b.score || 0) - (a.score || 0));
    sorted.slice(0, 8).forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = `leaderboard-row ${idx === 0 ? 'rank-1' : ''}`;
        
        let powerPill = '';
        if (p.active_power === 'SWAP_PASS') {
            powerPill = '<span class="status-swap-badge">⚡ SWAP POWER</span>';
        } else if (p.shield_active) {
            powerPill = '<span class="status-swap-badge" style="background: #2a9d8f;">🛡️ SHIELDED</span>';
        }

        row.innerHTML = `
            <span class="rank-badge">#${idx + 1}</span>
            <span class="player-info">${p.name} (Holding Box #${p.box_no || '?'}) ${powerPill}</span>
            <span class="score-badge">${p.score || 0} pts</span>
        `;
        podium.appendChild(row);
    });
}

function startSwapTimer(seconds) {
    let timeLeft = seconds || (currentGame && currentGame.swap_duration) || 90;
    const titleEl = document.getElementById('stage-swap-title');
    if (titleEl) {
        titleEl.textContent = `⚡ THE ${timeLeft}-SECOND HEIST IS LIVE! ⚡`;
    }
    const timerElem = document.getElementById('swap-countdown');
    timerElem.textContent = timeLeft + 's';
    if (window.stageSwapInterval) clearInterval(window.stageSwapInterval);
    window.stageSwapInterval = setInterval(() => {
        timeLeft--;
        timerElem.textContent = timeLeft + 's';
        if (timeLeft <= 0) clearInterval(window.stageSwapInterval);
    }, 1000);
}

function checkRadarSponsorClue() {
    const radar = document.getElementById('radar-clue-alert');
    if (!currentGame.sponsor_enabled || !currentGame.sponsor_boxes || currentGame.sponsor_boxes.length === 0) {
        radar.style.display = 'none';
        return;
    }

    radar.style.display = 'block';
    const randomSponsor = currentGame.sponsor_boxes[Math.floor(Math.random() * currentGame.sponsor_boxes.length)];
    const holder = currentPlayers.find(p => p.box_no === randomSponsor.box);

    const clueMsg = holder
        ? `A Grand Sponsor Gift (#${randomSponsor.box} - ${randomSponsor.clue || 'Secret'}) is currently held by someone in the room!`
        : `A Grand Sponsor Gift (#${randomSponsor.box}) is still waiting to be claimed on the table!`;

    document.getElementById('radar-clue-text').textContent = clueMsg;
}

// ==========================================
// 5. VOXEL 3D GRAND UNWRAPPING FINALE ENGINE
// ==========================================
let voxelAnimationId = null;

function triggerRevealCountdown() {
    let count = 5;
    const el = document.getElementById('reveal-countdown-timer');
    if (el) el.textContent = count;

    initVoxelRevealCanvas();

    if (window.revealCountInterval) clearInterval(window.revealCountInterval);
    window.revealCountInterval = setInterval(() => {
        count--;
        if (count > 0) {
            if (el) el.textContent = count;
        } else {
            clearInterval(window.revealCountInterval);
            if (el) el.textContent = '🎉 UNWRAP! 🎉';
            triggerVoxelBoxExplosion();
            if (window.confetti) {
                window.confetti({ particleCount: 220, spread: 100, origin: { y: 0.6 } });
            }
            showSponsorWinners();
        }
    }, 1000);
}

// Voxel 3D Isometric Engine State
let voxelState = {
    canvas: null,
    ctx: null,
    lidY: 0,
    lidVy: 0,
    isExploded: false,
    particles: [],
    presentsFloating: [],
    frame: 0
};

function initVoxelRevealCanvas() {
    const canvas = document.getElementById('voxel-reveal-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    voxelState = {
        canvas,
        ctx,
        lidY: 0,
        lidVy: 0,
        isExploded: false,
        particles: [],
        presentsFloating: [],
        frame: 0
    };

    if (voxelAnimationId) cancelAnimationFrame(voxelAnimationId);

    function loop() {
        voxelState.frame++;
        renderVoxelScene();
        voxelAnimationId = requestAnimationFrame(loop);
    }
    loop();
}

function triggerVoxelBoxExplosion() {
    voxelState.isExploded = true;
    voxelState.lidVy = -14;

    // Spawn 100 colorful voxel cubes bursting outward
    const colors = ['#dc2626', '#ef4444', '#fbbf24', '#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#ffffff'];
    for (let i = 0; i < 90; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 12;
        voxelState.particles.push({
            x: voxelState.canvas.width / 2,
            y: 220,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - (5 + Math.random() * 6),
            size: 8 + Math.random() * 8,
            color: colors[Math.floor(Math.random() * colors.length)],
            rot: Math.random() * Math.PI,
            vRot: (Math.random() - 0.5) * 0.2
        });
    }

    // Floating prize voxel representations
    voxelState.presentsFloating = [
        { type: '🏆', x: voxelState.canvas.width / 2 - 120, y: 220, targetY: 110, scale: 0 },
        { type: '🎧', x: voxelState.canvas.width / 2, y: 220, targetY: 80, scale: 0 },
        { type: '⭐', x: voxelState.canvas.width / 2 + 120, y: 220, targetY: 110, scale: 0 }
    ];
}

function drawIsoVoxel(ctx, x, y, size, topCol, leftCol, rightCol) {
    const h = size * 0.5;
    const w = size * 0.866;

    // Top face
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + w, y - h);
    ctx.lineTo(x, y);
    ctx.lineTo(x - w, y - h);
    ctx.closePath();
    ctx.fill();

    // Left face
    ctx.fillStyle = leftCol;
    ctx.beginPath();
    ctx.moveTo(x - w, y - h);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - w, y + h);
    ctx.closePath();
    ctx.fill();

    // Right face
    ctx.fillStyle = rightCol;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y - h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + size);
    ctx.closePath();
    ctx.fill();
}

function renderVoxelScene() {
    const { canvas, ctx, frame } = voxelState;
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Festive background gradient with subtle starfield
    const grad = ctx.createRadialGradient(canvas.width / 2, 220, 20, canvas.width / 2, 220, 380);
    grad.addColorStop(0, '#1a1024');
    grad.addColorStop(1, '#070a12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Floor shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(canvas.width / 2, 310, 160, 45, 0, 0, Math.PI * 2);
    ctx.fill();

    const hover = Math.sin(frame * 0.06) * 6;
    const cx = canvas.width / 2;
    const cy = 230 + hover;

    // 1. Draw Mini Voxel Santa on left
    const santaBob = Math.sin(frame * 0.1) * 8;
    drawIsoVoxel(ctx, cx - 180, 260 + santaBob, 28, '#ef4444', '#b91c1c', '#991b1b'); // coat
    drawIsoVoxel(ctx, cx - 180, 222 + santaBob, 18, '#fcd34d', '#f59e0b', '#d97706'); // head
    drawIsoVoxel(ctx, cx - 180, 198 + santaBob, 14, '#ef4444', '#dc2626', '#b91c1c'); // hat
    drawIsoVoxel(ctx, cx - 180, 180 + santaBob, 8, '#ffffff', '#e2e8f0', '#cbd5e1'); // pom-pom
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('🎅 VOXEL SANTA', cx - 225, 305 + santaBob);

    // 2. Draw Mini Voxel Elf on right
    const elfBob = Math.cos(frame * 0.1) * 8;
    drawIsoVoxel(ctx, cx + 180, 260 + elfBob, 28, '#10b981', '#047857', '#065f46'); // tunic
    drawIsoVoxel(ctx, cx + 180, 222 + elfBob, 18, '#fcd34d', '#f59e0b', '#d97706'); // head
    drawIsoVoxel(ctx, cx + 180, 198 + elfBob, 14, '#10b981', '#059669', '#047857'); // cap
    drawIsoVoxel(ctx, cx + 180, 180 + elfBob, 8, '#fbbf24', '#f59e0b', '#d97706'); // bell
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('🧝 VOXEL ELF', cx + 145, 305 + elfBob);

    // 3. Draw Large 3D Isometric Voxel Gift Box
    const boxSize = 75;
    // Box Body
    drawIsoVoxel(ctx, cx, cy + 30, boxSize, '#dc2626', '#991b1b', '#7f1d1d');
    // Gold Ribbon cross
    drawIsoVoxel(ctx, cx, cy + 30, boxSize * 0.35, '#fbbf24', '#d97706', '#b45309');

    // Box Lid (blows off upon explosion)
    if (voxelState.isExploded) {
        voxelState.lidY += voxelState.lidVy;
        voxelState.lidVy += 0.45; // gravity
        const lidY = cy - 45 + voxelState.lidY;
        drawIsoVoxel(ctx, cx, lidY, boxSize * 1.08, '#ef4444', '#b91c1c', '#991b1b');
        drawIsoVoxel(ctx, cx, lidY - 18, 22, '#fbbf24', '#f59e0b', '#d97706'); // bow
    } else {
        const lidY = cy - 45;
        drawIsoVoxel(ctx, cx, lidY, boxSize * 1.08, '#ef4444', '#b91c1c', '#991b1b');
        drawIsoVoxel(ctx, cx, lidY - 18, 22, '#fbbf24', '#f59e0b', '#d97706'); // bow
    }

    // 4. Update & Draw Voxel Exploding Particles
    voxelState.particles.forEach((p, idx) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35; // gravity
        p.rot += p.vRot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        drawIsoVoxel(ctx, 0, 0, p.size, p.color, p.color, p.color);
        ctx.restore();
    });

    // Remove particles offscreen
    voxelState.particles = voxelState.particles.filter(p => p.y < canvas.height + 40);

    // 5. Draw Floating Voxel Trophy / Prize Badges
    if (voxelState.isExploded) {
        voxelState.presentsFloating.forEach(p => {
            if (p.y > p.targetY) p.y -= 2.2;
            if (p.scale < 1) p.scale += 0.04;
            ctx.save();
            ctx.font = `${Math.floor(48 * p.scale)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.shadowColor = '#fbbf24';
            ctx.shadowBlur = 18;
            ctx.fillText(p.type, p.x, p.y);
            ctx.restore();
        });

        // Banner text over box
        ctx.save();
        ctx.font = '900 32px sans-serif';
        ctx.fillStyle = '#ffd700';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(255, 215, 0, 0.8)';
        ctx.shadowBlur = 20;
        ctx.fillText('🎉 UNWRAP YOUR BOX NOW! 🎉', cx, cy - 80);
        ctx.restore();
    }
}

function showSponsorWinners() {
    if (!currentGame.sponsor_enabled || !currentGame.sponsor_boxes || currentGame.sponsor_boxes.length === 0) return;
    const container = document.getElementById('reveal-sponsor-showcase');
    container.style.display = 'block';
    const grid = document.getElementById('sponsor-winners-grid');
    grid.innerHTML = '';

    currentGame.sponsor_boxes.forEach(s => {
        const holder = currentPlayers.find(p => p.box_no === s.box);
        const card = document.createElement('div');
        card.style.background = '#1b2a47';
        card.style.border = '2px solid var(--gold)';
        card.style.padding = '16px';
        card.style.borderRadius = '8px';
        card.style.margin = '10px';
        card.innerHTML = `
            <div style="font-size: 18px; color: var(--gold); font-weight: 800;">${s.prize} (Box #${s.box})</div>
            <div style="font-size: 22px; font-weight: 900; margin-top: 6px;">${holder ? holder.name : 'Unclaimed'}</div>
        `;
        grid.appendChild(card);
    });
}

function listenToUpdates() {
    window.arenaBackend.onUpdate((type, payload) => {
        if (type === 'GAME_UPDATED') {
            currentGame = payload;
            updateStageHeader();
            applyPhase(currentGame.status);
        } else if (type === 'PLAYERS_UPDATED') {
            currentPlayers = payload;
            updateStageHeader();
            renderBoxOwnership();
        } else if (type === 'SWAP_EXECUTED') {
            onSwapExecuted(payload);
        } else if (type === 'SWAPS_UPDATED') {
            updateHeistMetrics();
        }
    });
}

function onSwapExecuted(swap) {
    updateHeistMetrics();
    window.arenaBackend.getPlayers(gameCode).then(p => {
        currentPlayers = p;
        updateStageHeader();
        renderBoxOwnership();
    });

    const ticker = document.getElementById('heist-live-ticker');
    if (ticker) {
        ticker.innerHTML = `🚨 <strong>SWAP DETECTED!</strong> ${swap.initiator_name} traded with ${swap.target_name}!`;
        ticker.style.color = '#f59e0b';
        setTimeout(() => {
            if (ticker) {
                ticker.innerHTML = `HEIST UNDERWAY — WATCH FOR SWAP ALARMS ON YOUR PHONE!`;
                ticker.style.color = '#4ade80';
            }
        }, 4000);
    }
}

async function updateHeistMetrics() {
    const swaps = await window.arenaBackend.getSwaps(gameCode);
    const swapCountEl = document.getElementById('metric-swap-count');
    const shieldCountEl = document.getElementById('metric-shield-count');
    const inPlayCountEl = document.getElementById('metric-in-play-count');

    const totalTrades = (swaps || []).length;
    const activeShields = (currentPlayers || []).filter(p => p.shield_active).length;
    const uniqueMovedBoxes = new Set((swaps || []).flatMap(s => [s.initiator_box, s.target_box].filter(Boolean))).size;

    if (swapCountEl) swapCountEl.textContent = totalTrades;
    if (shieldCountEl) shieldCountEl.textContent = activeShields;
    if (inPlayCountEl) inPlayCountEl.textContent = `${uniqueMovedBoxes} Gifts`;
}

// ==========================================
// 4. INTERACTIVE CHAOS ROULETTE WHEEL ENGINE
// ==========================================
const CHAOS_TWISTS = [
    { key: 'underdog', title: "⚡ UNDERDOG REVENGE! ⚡", desc: "All players in bottom 50% of trivia earn ONE free steal right now!", color: '#8b5cf6' },
    { key: 'oddeven', title: "🔄 ODD-EVEN FLIP! 🔄", desc: "All Odd-numbered boxes trade with an Even box near you in the hall!", color: '#06b6d4' },
    { key: 'color', title: "🎄 HOLIDAY COLOR CLASH! 🎄", desc: "Find someone wearing Red or Green in the hall and exchange gifts!", color: '#ef4444' },
    { key: 'grinch', title: "😈 THE GRINCH SHUFFLE! 😈", desc: "The player in 1st place must walk across the room and swap with last place!", color: '#f97316' },
    { key: 'crossteam', title: "🤝 CROSS-TEAM TRADE! 🤝", desc: "Swap gifts with a colleague from a different department or team!", color: '#6366f1' },
    { key: 'lucky7', title: "🎲 LUCKY 7 JACKPOT! 🎲", desc: "Anyone holding a box with the digit '7' (7, 17, 27, 70...) gets a bonus swap!", color: '#10b981' }
];

let wheelRotationAngle = 0;
let isWheelSpinning = false;

function triggerChaosWheelSpin() {
    const canvas = document.getElementById('chaos-roulette-canvas');
    if (!canvas) return;

    drawRouletteWheel(wheelRotationAngle);

    // Bind spin hub button
    const btnSpin = document.getElementById('btn-spin-wheel-stage');
    if (btnSpin) {
        btnSpin.onclick = () => executeRouletteSpin();
    }

    // Auto-spin on first phase arrival
    executeRouletteSpin();
}

function drawRouletteWheel(angleOffset) {
    const canvas = document.getElementById('chaos-roulette-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const radius = 195;
    const numSlices = CHAOS_TWISTS.length;
    const arc = (2 * Math.PI) / numSlices;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Outer golden rim with jewel pegs
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 10, 0, 2 * Math.PI);
    ctx.fillStyle = '#b45309';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd700';
    ctx.stroke();

    for (let i = 0; i < numSlices; i++) {
        const sliceAngle = angleOffset + i * arc;
        const twist = CHAOS_TWISTS[i];

        // Slice wedge
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, sliceAngle, sliceAngle + arc);
        ctx.closePath();
        ctx.fillStyle = twist.color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Label text along radius
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(sliceAngle + arc / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 15px sans-serif';
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 4;
        ctx.fillText(twist.title.replace(/[!⚡🔄🎄😈🤝🎲]/g, '').trim(), radius - 24, 6);
        ctx.restore();
    }

    // Center hub border
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, 2 * Math.PI);
    ctx.fillStyle = '#d97706';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
}

function executeRouletteSpin() {
    if (isWheelSpinning) return;
    isWheelSpinning = true;

    const winnerCard = document.getElementById('chaos-winner-card');
    if (winnerCard) winnerCard.style.display = 'none';

    // Fair random selection of winning slice
    const winIndex = Math.floor(Math.random() * CHAOS_TWISTS.length);
    const winningTwist = CHAOS_TWISTS[winIndex];

    const numSlices = CHAOS_TWISTS.length;
    const arc = (2 * Math.PI) / numSlices;

    // Pointer is at top (-Math.PI / 2). Calculate rotation to land winner directly under pointer
    const totalSpins = 6 + Math.floor(Math.random() * 3); // 6 to 8 full rotations
    const targetAngle = (totalSpins * 2 * Math.PI) + (1.5 * Math.PI) - (winIndex * arc) - (arc / 2);

    const startAngle = wheelRotationAngle % (2 * Math.PI);
    const duration = 5200; // 5.2 seconds smooth physics deceleration
    const startTime = performance.now();

    function easeOutCubic(t) {
        return (--t) * t * t + 1;
    }

    function animate(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = easeOutCubic(progress);

        wheelRotationAngle = startAngle + (targetAngle - startAngle) * eased;
        drawRouletteWheel(wheelRotationAngle);

        if (progress < 1) {
            requestAnimationFrame(animate);
        } else {
            isWheelSpinning = false;
            // Reveal outcome
            if (winnerCard) {
                winnerCard.style.display = 'block';
                document.getElementById('wheel-spinner').textContent = winningTwist.title;
                document.getElementById('chaos-instruction').textContent = winningTwist.desc;
            }
            if (window.confetti) {
                window.confetti({ particleCount: 160, spread: 80, origin: { y: 0.6 } });
            }
            // Broadcast decision to Admin Console
            window.arenaBackend.broadcastLocal('CHAOS_RESULT_DECIDED', winningTwist);
        }
    }
    requestAnimationFrame(animate);
}
