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

function startSwapTimer(seconds = 90) {
    let timeLeft = seconds;
    const timerElem = document.getElementById('swap-countdown');
    timerElem.textContent = timeLeft + 's';
    const interval = setInterval(() => {
        timeLeft--;
        timerElem.textContent = timeLeft + 's';
        if (timeLeft <= 0) clearInterval(interval);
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

function triggerRevealCountdown() {
    let count = 5;
    const el = document.getElementById('reveal-countdown-timer');
    el.textContent = count;
    const interval = setInterval(() => {
        count--;
        if (count > 0) {
            el.textContent = count;
        } else {
            clearInterval(interval);
            el.textContent = '🎉 UNWRAP! 🎉';
            if (window.confetti) {
                window.confetti({ particleCount: 200, spread: 100, origin: { y: 0.6 } });
            }
            showSponsorWinners();
        }
    }, 1000);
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
        ticker.innerHTML = `🚨 <strong>SWAP DETECTED!</strong> A gift just changed hands in the room!`;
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

    if (swapCountEl) swapCountEl.textContent = swaps.length;
    if (shieldCountEl) shieldCountEl.textContent = currentPlayers.filter(p => p.shield_active).length;
    if (inPlayCountEl) {
        const movedCount = currentPlayers.filter(p => (p.swaps_made || 0) > 0 || (p.times_stolen_from || 0) > 0).length;
        inPlayCountEl.textContent = `${movedCount || swaps.length * 2} Gifts`;
    }
}

function triggerChaosWheelSpin() {
    const twists = [
        {
            title: "⚡ UNDERDOG REVENGE! ⚡",
            desc: "All players in the bottom 50% of the leaderboard earn ONE free steal right now!"
        },
        {
            title: "🔄 ODD-EVEN FLIP! 🔄",
            desc: "Anyone holding an Odd-numbered box must swap with someone holding an Even box!"
        },
        {
            title: "🎄 HOLIDAY COLOR CLASH! 🎄",
            desc: "Find someone wearing Red or Green in the hall and exchange your gifts!"
        },
        {
            title: "😈 GRINCH CURSE! 😈",
            desc: "The player in 1st place must walk across the hall and trade with the player in last place!"
        },
        {
            title: "🤝 CROSS-TEAM SHUFFLE! 🤝",
            desc: "Swap boxes with a colleague from a different department or project team!"
        }
    ];

    const spinner = document.getElementById('wheel-spinner');
    const desc = document.getElementById('chaos-instruction');
    if (!spinner || !desc) return;

    let cycles = 0;
    const maxCycles = 20;
    const interval = setInterval(() => {
        cycles++;
        const rand = twists[cycles % twists.length];
        spinner.textContent = rand.title;
        desc.textContent = rand.desc;

        if (cycles >= maxCycles) {
            clearInterval(interval);
            // Land on the ultimate crowd-pleaser: Underdog Revenge!
            spinner.textContent = "⚡ UNDERDOG REVENGE! ⚡";
            desc.textContent = "All players in the bottom 50% of the leaderboard earn ONE free steal right now!";
            if (window.confetti) {
                window.confetti({ particleCount: 180, spread: 90, origin: { y: 0.6 } });
            }
        }
    }, 120);
}
