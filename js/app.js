/**
 * White Elephant Arena — Mobile Player Client Logic
 */

let myPlayer = null;
let currentGame = null;
let allPlayers = [];
let currentQuestions = [];
let tapScore = 0;
let lastKnownPhase = null;

document.addEventListener('DOMContentLoaded', async () => {
    restoreLocalPlayer();
    setupEventListeners();
    listenToUpdates();
    
    // Active polling heartbeat every 600ms to guarantee phase transitions in all browsers & incognito tabs!
    setInterval(async () => {
        const pin = (currentGame && currentGame.code) || (myPlayer && myPlayer.game_code) || 'SANTA26';
        const g = await window.arenaBackend.getGame(pin);
        if (g) {
            if (!currentGame || g.status !== lastKnownPhase || g.current_round !== currentGame.current_round) {
                currentGame = g;
                lastKnownPhase = g.status;
                handlePhaseTransition(g.status);
            }
        }
        
        // Also sync player state
        if (myPlayer) {
            const players = await window.arenaBackend.getPlayers(pin);
            const updated = players.find(p => p.id === myPlayer.id);
            if (updated && (updated.box_no !== myPlayer.box_no || updated.active_power !== myPlayer.active_power || updated.shield_active !== myPlayer.shield_active)) {
                const oldBox = myPlayer.box_no;
                myPlayer = updated;
                localStorage.setItem('we_local_player', JSON.stringify(myPlayer));
                updateHud();
                if (oldBox && updated.box_no && oldBox !== updated.box_no) {
                    triggerSwapAlarm(oldBox, updated.box_no);
                }
            }
        }
    }, 600);
});

function restoreLocalPlayer() {
    const saved = localStorage.getItem('we_local_player');
    if (saved) {
        myPlayer = JSON.parse(saved);
        updateHud();
        switchScreen(myPlayer.box_no ? 'screen-holding' : 'screen-claim');
        checkHoldingStatus();
    } else {
        switchScreen('screen-join');
    }
}

function updateHud() {
    if (!myPlayer) return;
    document.getElementById('hud-player-name').textContent = myPlayer.name;
    document.getElementById('hud-box-num').textContent = myPlayer.box_no ? '#' + myPlayer.box_no : 'None';
    document.getElementById('holding-box-display').textContent = myPlayer.box_no ? '#' + myPlayer.box_no : '#--';
}

function switchScreen(screenId) {
    document.querySelectorAll('.mobile-screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(screenId);
    if (target) target.classList.add('active');
}

function setupEventListeners() {
    // 1. Join
    document.getElementById('btn-player-join').addEventListener('click', async () => {
        const name = document.getElementById('join-name').value.trim();
        const pin = document.getElementById('join-pin').value.trim().toUpperCase() || 'SANTA26';

        if (!name) {
            alert("Please enter your name!");
            return;
        }

        const game = await window.arenaBackend.getGame(pin);
        currentGame = game || { code: pin, status: 'CLAIMING', current_round: 1 };

        myPlayer = {
            id: 'p_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            name: name,
            game_code: pin,
            box_no: null,
            score: 0,
            active_power: 'NONE'
        };

        await window.arenaBackend.registerOrUpdatePlayer(currentGame.code, myPlayer);
        localStorage.setItem('we_local_player', JSON.stringify(myPlayer));

        updateHud();
        switchScreen('screen-claim');
    });

    // 2. Claim Box
    document.getElementById('btn-claim-box').addEventListener('click', async () => {
        const boxInput = document.getElementById('claim-box-input');
        const boxNo = parseInt(boxInput.value, 10);
        const errMsg = document.getElementById('claim-error-msg');
        errMsg.textContent = '';

        if (!boxNo || boxNo < 1) {
            errMsg.textContent = 'Please enter a valid box number (e.g. 1 to 100).';
            return;
        }

        const pin = (currentGame && currentGame.code) || (myPlayer && myPlayer.game_code) || 'SANTA26';
        const players = await window.arenaBackend.getPlayers(pin);
        const taken = players.find(p => p.box_no === boxNo && p.id !== myPlayer.id);

        if (taken) {
            errMsg.textContent = `Box #${boxNo} was already claimed by ${taken.name}! Pick another.`;
            return;
        }

        myPlayer.box_no = boxNo;
        myPlayer.game_code = pin;
        await window.arenaBackend.registerOrUpdatePlayer(pin, myPlayer);
        localStorage.setItem('we_local_player', JSON.stringify(myPlayer));

        updateHud();
        switchScreen('screen-holding');
        checkHoldingStatus();
    });

    // Speed Tap
    document.getElementById('btn-speed-tap').addEventListener('click', () => {
        tapScore++;
        document.getElementById('tap-count-display').textContent = tapScore;
    });

    // Search Swap targets
    document.getElementById('swap-search').addEventListener('input', (e) => {
        renderSwapTargets(e.target.value.toLowerCase());
    });

    // Dismiss Swap Alarm
    document.getElementById('btn-dismiss-alarm').addEventListener('click', () => {
        document.getElementById('swap-alarm-modal').style.display = 'none';
    });
}

function checkHoldingStatus() {
    if (!currentGame || !myPlayer || !myPlayer.box_no) return;
    const isSponsor = (currentGame.sponsor_boxes || []).some(b => b.box === myPlayer.box_no);
    document.getElementById('whisper-alert').style.display = isSponsor ? 'block' : 'none';
}

function handlePhaseTransition(phase) {
    if (!myPlayer) return;

    if (phase === 'CLAIMING' || phase === 'SETUP') {
        if (!myPlayer.box_no) {
            switchScreen('screen-claim');
        } else {
            switchScreen('screen-holding');
            checkHoldingStatus();
        }
    } else if (phase === 'ROUND_QUIZ') {
        switchScreen('screen-quiz');
        setupQuizScreen();
    } else if (phase === 'ROUND_SWAP') {
        if (myPlayer.active_power === 'SWAP_PASS') {
            switchScreen('screen-swap');
            renderSwapTargets();
        } else {
            switchScreen('screen-holding');
            document.getElementById('holding-status-title').textContent = myPlayer.shield_active ? '🛡️ Shield Active!' : 'Holding Securely';
            document.getElementById('holding-status-desc').textContent = myPlayer.shield_active
                ? 'Your box is immune to swaps this round!'
                : 'Other colleagues are trading right now. Watch out!';
        }
    } else if (phase === 'REVEAL') {
        switchScreen('screen-unwrap');
        document.getElementById('final-box-display').textContent = '#' + (myPlayer.box_no || '--');
        if (window.confetti) {
            window.confetti({ particleCount: 150, spread: 80, origin: { y: 0.5 } });
        }
    }
}

async function setupQuizScreen() {
    const pin = (currentGame && currentGame.code) || 'SANTA26';
    const qList = await window.arenaBackend.getQuestions(pin);
    const roundIdx = (currentGame && currentGame.current_round ? currentGame.current_round - 1 : 0);
    const q = (qList && qList[roundIdx]) ? qList[roundIdx] : {
        prompt: "What is the most ordered beverage or snack in our office this year?",
        question_type: 'trivia',
        options: ["Cold Brew / Filter Coffee", "Masala Chai", "Green Tea", "Energy Drinks"],
        correct_option: 0,
        duration_seconds: 30
    };

    document.getElementById('mobile-quiz-prompt').textContent = q.prompt;

    const optContainer = document.getElementById('mobile-options-container');
    const tapArea = document.getElementById('mobile-speed-tap-area');

    if (q.question_type === 'speed_tap') {
        optContainer.style.display = 'none';
        tapArea.style.display = 'block';
        tapScore = 0;
        document.getElementById('tap-count-display').textContent = '0';
    } else {
        optContainer.style.display = 'flex';
        tapArea.style.display = 'none';
        optContainer.innerHTML = '';

        const letters = ['A', 'B', 'C', 'D'];
        (q.options || []).forEach((opt, idx) => {
            const btn = document.createElement('button');
            btn.className = 'btn-opt';
            btn.innerHTML = `<span style="color: var(--gold); font-weight: 800; margin-right: 8px;">${letters[idx]}.</span> ${opt}`;
            btn.onclick = async () => {
                if (btn.classList.contains('locked')) return;
                document.querySelectorAll('.btn-opt').forEach(b => {
                    b.classList.remove('selected');
                    b.classList.add('locked');
                });
                btn.classList.add('selected');
                
                // Visual feedback: green border and points banner
                btn.style.borderColor = '#10b981';
                btn.style.background = '#0e382b';
                
                const isCorrect = (idx === (q.correct_option || 0));
                const pointsEarned = isCorrect ? 100 : 20;
                myPlayer.score = (myPlayer.score || 0) + pointsEarned;
                await window.arenaBackend.registerOrUpdatePlayer(pin, myPlayer);
                
                // Show points notification badge
                const note = document.createElement('div');
                note.style.textAlign = 'center';
                note.style.color = '#4ade80';
                note.style.fontWeight = '800';
                note.style.marginTop = '12px';
                note.textContent = isCorrect ? '✓ Correct! +100 Points' : 'Answer submitted! +20 Points';
                optContainer.appendChild(note);
            };
            optContainer.appendChild(btn);
        });
    }

    let left = q.duration_seconds || 30;
    const el = document.getElementById('mobile-quiz-timer');
    el.textContent = left + 's';
    const interval = setInterval(() => {
        left--;
        el.textContent = left + 's';
        if (left <= 0) {
            clearInterval(interval);
            if (q.question_type === 'speed_tap') {
                myPlayer.score = (myPlayer.score || 0) + (tapScore * 10);
                window.arenaBackend.registerOrUpdatePlayer(pin, myPlayer);
            }
        }
    }, 1000);
}

function renderSwapTargets(filter = '') {
    const list = document.getElementById('swap-targets-list');
    list.innerHTML = '';

    const targets = allPlayers.filter(p => p.id !== myPlayer.id && p.box_no);
    const filtered = targets.filter(p =>
        (p.name || '').toLowerCase().includes(filter) ||
        (p.box_no + '').includes(filter)
    );

    if (filtered.length === 0) {
        list.innerHTML = '<p class="muted">No colleagues found to swap with.</p>';
        return;
    }

    filtered.forEach(p => {
        const card = document.createElement('div');
        card.className = 'target-card';
        card.innerHTML = `
            <div>
                <div class="target-name">${p.name} ${p.shield_active ? '🛡️' : ''}</div>
                <div style="font-size: 12px; color: #8da2c0;">Holding <span class="target-box">#${p.box_no}</span></div>
            </div>
            <button class="btn-swap-action" ${p.shield_active ? 'disabled style="opacity: 0.5;"' : ''} onclick="executeSwapWith('${p.id}')">
                ${p.shield_active ? 'Shielded' : 'Swap ⇄'}
            </button>
        `;
        list.appendChild(card);
    });
}

window.executeSwapWith = async (targetId) => {
    try {
        const pin = (currentGame && currentGame.code) || 'SANTA26';
        await window.arenaBackend.executeSwap(pin, myPlayer.id, targetId, (currentGame && currentGame.current_round) || 1);
        myPlayer.active_power = 'NONE';
        const players = await window.arenaBackend.getPlayers(pin);
        const me = players.find(p => p.id === myPlayer.id);
        if (me) myPlayer = me;
        localStorage.setItem('we_local_player', JSON.stringify(myPlayer));

        updateHud();
        switchScreen('screen-holding');
        alert("✓ Swap successful! Walk over and physically exchange boxes!");
    } catch (err) {
        alert(err.message || "Failed to execute swap");
    }
};

function listenToUpdates() {
    window.arenaBackend.onUpdate((type, payload) => {
        if (type === 'PLAYERS_UPDATED') {
            allPlayers = payload;
            if (myPlayer) {
                const updatedMe = allPlayers.find(p => p.id === myPlayer.id);
                if (updatedMe) {
                    const oldBox = myPlayer.box_no;
                    myPlayer = updatedMe;
                    localStorage.setItem('we_local_player', JSON.stringify(myPlayer));
                    updateHud();

                    if (oldBox && updatedMe.box_no && oldBox !== updatedMe.box_no) {
                        triggerSwapAlarm(oldBox, updatedMe.box_no);
                    }
                }
            }
            if (document.getElementById('screen-swap').classList.contains('active')) {
                renderSwapTargets();
            }
        } else if (type === 'GAME_UPDATED') {
            currentGame = payload;
            handlePhaseTransition(currentGame.status);
        }
    });
}

function triggerSwapAlarm(oldBox, newBox) {
    const modal = document.getElementById('swap-alarm-modal');
    document.getElementById('alarm-old-box').textContent = '#' + oldBox;
    document.getElementById('alarm-new-box').textContent = '#' + newBox;
    modal.style.display = 'flex';
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}
