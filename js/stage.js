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
            startSwapTimer();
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
    let timeLeft = 90;
    if (typeof seconds === 'number' && seconds > 0) {
        timeLeft = seconds;
    } else if (currentGame && currentGame.swap_timer_end) {
        const remaining = Math.round((new Date(currentGame.swap_timer_end).getTime() - Date.now()) / 1000);
        timeLeft = remaining > 0 ? remaining : (currentGame.swap_duration || 90);
    } else if (currentGame && currentGame.swap_duration) {
        timeLeft = parseInt(currentGame.swap_duration, 10) || 90;
    }

    const titleEl = document.getElementById('stage-swap-title');
    if (titleEl) {
        titleEl.textContent = `⚡ THE ${timeLeft}-SECOND HEIST IS LIVE! ⚡`;
    }
    const timerElem = document.getElementById('swap-countdown');
    if (timerElem) {
        timerElem.textContent = timeLeft + 's';
        timerElem.style.color = '#ffd700';
    }

    if (window.stageSwapInterval) clearInterval(window.stageSwapInterval);
    window.stageSwapInterval = setInterval(() => {
        timeLeft--;
        if (timerElem) {
            timerElem.textContent = timeLeft > 0 ? timeLeft + 's' : "TIME'S UP!";
            if (timeLeft <= 5) {
                timerElem.style.color = '#ef4444';
            }
        }
        if (timeLeft <= 0) {
            clearInterval(window.stageSwapInterval);
        }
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
// 5. CLEAN GIFT BOX UNWRAPPING FINALE ENGINE
// ==========================================
let confettiAnimationId = null;

function triggerRevealCountdown() {
    let count = 3;
    const ring = document.getElementById('unwrap-countdown-ring');
    const numEl = document.getElementById('unwrap-countdown-number');
    const boxWrap = document.getElementById('present-box-wrapper');
    const rays = document.getElementById('unwrap-light-rays');
    const triumphCard = document.getElementById('reveal-triumph-card');

    if (boxWrap) boxWrap.classList.remove('unwrapped');
    if (rays) rays.classList.remove('active');
    if (triumphCard) triumphCard.style.display = 'none';
    if (ring) ring.style.display = 'flex';
    if (numEl) numEl.textContent = count;

    const btnReplay = document.getElementById('btn-replay-unwrap');
    if (btnReplay) {
        btnReplay.onclick = () => triggerRevealCountdown();
    }

    if (window.revealCountInterval) clearInterval(window.revealCountInterval);
    window.revealCountInterval = setInterval(() => {
        count--;
        if (count > 0) {
            if (numEl) numEl.textContent = count;
        } else {
            clearInterval(window.revealCountInterval);
            if (ring) ring.style.display = 'none';
            executeGiftBoxOpen();
        }
    }, 1000);
}

function executeGiftBoxOpen() {
    const boxWrap = document.getElementById('present-box-wrapper');
    const rays = document.getElementById('unwrap-light-rays');
    const triumphCard = document.getElementById('reveal-triumph-card');

    // Pop open the box lid & untie bow
    if (boxWrap) boxWrap.classList.add('unwrapped');
    // Activate rotating golden light rays
    if (rays) rays.classList.add('active');

    // Launch rich canvas confetti
    launchUnwrapConfetti();

    if (window.confetti) {
        window.confetti({ particleCount: 200, spread: 100, origin: { y: 0.55 } });
    }

    // Display celebratory triumph banner
    setTimeout(() => {
        if (triumphCard) triumphCard.style.display = 'block';
    }, 600);

    showSponsorWinners();
}

function launchUnwrapConfetti() {
    const canvas = document.getElementById('unwrap-confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = canvas.parentElement.clientWidth || 800;
    canvas.height = canvas.parentElement.clientHeight || 440;

    const pieces = [];
    const colors = ['#ffd700', '#e63946', '#2a9d8f', '#f4a261', '#9d4edd', '#ffffff', '#38bdf8'];
    for (let i = 0; i < 110; i++) {
        pieces.push({
            x: canvas.width / 2 + (Math.random() - 0.5) * 120,
            y: canvas.height / 2 + 40,
            vx: (Math.random() - 0.5) * 16,
            vy: -(6 + Math.random() * 12),
            size: 7 + Math.random() * 8,
            color: colors[Math.floor(Math.random() * colors.length)],
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.2,
            gravity: 0.28
        });
    }

    if (confettiAnimationId) cancelAnimationFrame(confettiAnimationId);

    function frame() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let alive = false;
        pieces.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += p.gravity;
            p.rot += p.vRot;

            if (p.y < canvas.height + 25) {
                alive = true;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
                ctx.restore();
            }
        });

        if (alive) {
            confettiAnimationId = requestAnimationFrame(frame);
        }
    }
    frame();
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
function getChaosTwists() {
    if (currentGame && Array.isArray(currentGame.wheel_options) && currentGame.wheel_options.length >= 2) {
        return currentGame.wheel_options.map((opt, idx) => ({
            id: opt.id || ('TWIST_' + idx),
            title: opt.label || 'Party Twist',
            desc: opt.desc || 'Wildcard twist activated!',
            color: opt.color || '#e63946',
            action_type: opt.action_type || 'MINGLING_SWAP'
        }));
    }
    return [
        { id: 'UNDERDOG_STEAL', title: '⚡ Underdog Revenge', desc: 'Bottom 50% score players get 1 free swap pass!', color: '#e63946', action_type: 'UNDERDOG_STEAL' },
        { id: 'GRINCH_SWAP', title: '🦹 Grinch Heist', desc: 'The #1 Leader and Last Place player swap boxes!', color: '#f77f00', action_type: 'GRINCH_SWAP' },
        { id: 'ODD_EVEN_SWAP', title: '🔢 Odd & Even Swap', desc: 'All odd box numbers trade gifts with even box numbers!', color: '#2a9d8f', action_type: 'MINGLING_SWAP' },
        { id: 'COLOR_MATCH', title: '👔 Color Match Swap', desc: 'Find a colleague wearing the same color shirt & swap!', color: '#3a86ff', action_type: 'MINGLING_SWAP' },
        { id: 'HOLIDAY_ATTIRE', title: '🎄 Holiday Attire Steal', desc: 'Anyone wearing Red, Green, or Festive attire gets 1 steal!', color: '#9d4edd', action_type: 'MINGLING_SWAP' },
        { id: 'NEIGHBOR_SHUFFLE', title: '🤝 Neighbor Trade', desc: 'Swap presents with whoever is standing closest to you!', color: '#06d6a0', action_type: 'MINGLING_SWAP' }
    ];
}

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
    const twists = getChaosTwists();
    const numSlices = twists.length;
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
        const twist = twists[i];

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
        ctx.font = 'bold 14px sans-serif';
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 4;
        const cleanTitle = twist.title.replace(/[!⚡🔄🎄😈🤝🎲🦹🔢👔]/g, '').trim();
        ctx.fillText(cleanTitle, radius - 24, 5);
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

    const twists = getChaosTwists();
    // Fair random selection of winning slice
    const winIndex = Math.floor(Math.random() * twists.length);
    const winningTwist = twists[winIndex];

    const numSlices = twists.length;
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
