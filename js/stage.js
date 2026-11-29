/**
 * White Elephant Arena — Big Screen Stage Controller
 */

let gameCode = 'SANTA26';
let currentGame = null;
let currentPlayers = [];
let questions = [];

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
            break;
        case 'ROUND_QUIZ':
            document.getElementById('view-quiz').classList.add('active');
            displayActiveQuiz();
            break;
        case 'ROUND_SWAP':
            document.getElementById('view-swap').classList.add('active');
            startSwapTimer(90);
            checkRadarSponsorClue();
            break;
        case 'CHAOS_WHEEL':
            document.getElementById('view-chaos').classList.add('active');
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

    document.getElementById('quiz-round-tag').textContent = `ROUND ${currentGame.current_round || 1}: ${(q.question_type || 'TRIVIA').toUpperCase()}`;
    document.getElementById('quiz-prompt-text').textContent = q.prompt;

    const optGrid = document.getElementById('quiz-options-grid');
    optGrid.innerHTML = '';
    (q.options || []).forEach((opt, idx) => {
        const div = document.createElement('div');
        div.className = 'quiz-opt';
        const letters = ['A', 'B', 'C', 'D'];
        div.innerHTML = `<span style="color: var(--gold); font-weight: 900; margin-right: 12px;">${letters[idx]}.</span> ${opt}`;
        optGrid.appendChild(div);
    });

    let timeLeft = q.duration_seconds || 30;
    const timerElem = document.getElementById('quiz-countdown');
    timerElem.textContent = timeLeft + 's';
    const interval = setInterval(() => {
        timeLeft--;
        timerElem.textContent = timeLeft + 's';
        if (timeLeft <= 0) clearInterval(interval);
    }, 1000);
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
    const feed = document.getElementById('stage-swap-feed');
    const card = document.createElement('div');
    card.className = 'stage-swap-card';
    card.innerHTML = `
        <span>⚡ <strong>${swap.initiator_name}</strong> took Box <span style="color: var(--gold);">#${swap.target_box}</span></span>
        <span>⇄</span>
        <span><strong>${swap.target_name}</strong> gets Box <span style="color: var(--gold);">#${swap.initiator_box}</span></span>
    `;
    feed.prepend(card);
}
