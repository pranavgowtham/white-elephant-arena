/**
 * White Elephant Arena — Mobile Player Client Logic
 */

let myPlayer = null;
let currentGame = null;
let allPlayers = [];
let currentQuestions = [];
let tapScore = 0;
let lastKnownPhase = null;
let lastKnownRound = null;
let activeQuizTimerInterval = null;

document.addEventListener('DOMContentLoaded', async () => {
    restoreLocalPlayer();
    setupEventListeners();
    listenToUpdates();
    
    // Active polling heartbeat every 600ms to guarantee phase transitions in all browsers & incognito tabs!
    setInterval(async () => {
        const pin = (currentGame && currentGame.code) || (myPlayer && myPlayer.game_code) || 'SANTA26';
        const g = await window.arenaBackend.getGame(pin);
        if (g) {
            if (!currentGame || g.status !== lastKnownPhase || g.current_round !== lastKnownRound) {
                currentGame = g;
                lastKnownPhase = g.status;
                lastKnownRound = g.current_round;
                handlePhaseTransition(g.status);
            }
        }
        
        // Also sync player state
        if (myPlayer) {
            const players = await window.arenaBackend.getPlayers(pin);
            const updated = players.find(p => p.id === myPlayer.id);
            if (updated) {
                const oldBox = myPlayer.box_no;
                const hadPower = myPlayer.active_power;
                myPlayer = updated;
                localStorage.setItem('we_local_player', JSON.stringify(myPlayer));
                updateHud();
                if (oldBox && updated.box_no && oldBox !== updated.box_no) {
                    triggerSwapAlarm(oldBox, updated.box_no);
                }
                // Transition to swap screen if granted power while on swap phase
                if (currentGame && currentGame.status === 'ROUND_SWAP' && myPlayer.active_power === 'SWAP_PASS' && hadPower !== 'SWAP_PASS') {
                    switchScreen('screen-swap');
                    renderSwapTargets();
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

    // Dismiss Swap Alarm Toast
    const closeToast = document.getElementById('btn-close-toast');
    if (closeToast) {
        closeToast.addEventListener('click', (e) => {
            e.stopPropagation();
            document.getElementById('swap-alarm-toast').style.display = 'none';
        });
    }
}

function checkHoldingStatus() {
    if (!currentGame || !myPlayer || !myPlayer.box_no) return;
    const isSponsor = (currentGame.sponsor_boxes || []).some(b => b.box === myPlayer.box_no);
    document.getElementById('whisper-alert').style.display = isSponsor ? 'block' : 'none';
}

function handlePhaseTransition(phase) {
    if (!myPlayer) return;

    if (phase !== 'ROUND_QUIZ' && activeQuizTimerInterval) {
        clearInterval(activeQuizTimerInterval);
        activeQuizTimerInterval = null;
    }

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
    } else if (phase === 'ROUND_LEADERBOARD') {
        switchScreen('screen-leaderboard');
        document.getElementById('leaderboard-my-score').textContent = (myPlayer.score || 0) + ' Points';
        const powerElem = document.getElementById('leaderboard-my-power');
        if (myPlayer.active_power === 'SWAP_PASS') {
            powerElem.innerHTML = '⚡ <strong>CONGRATULATIONS!</strong> You earned a <strong>SWAP PASS</strong>! Get ready to trade in the next window.';
            powerElem.style.color = '#e0aaff';
        } else if (myPlayer.shield_active) {
            powerElem.innerHTML = '🛡️ <strong>IMMUNITY SHIELD ACTIVATED!</strong> Your box cannot be stolen this round.';
            powerElem.style.color = '#2a9d8f';
        } else {
            powerElem.innerHTML = '📦 <strong>SAFE HOLDING:</strong> You are holding Box #' + (myPlayer.box_no || '?') + '. Watch out as colleagues execute trades!';
            powerElem.style.color = '#f4a261';
        }
    } else if (phase === 'ROUND_SWAP') {
        startMobileSwapTimer();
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
        const holdingBar = document.getElementById('holding-swap-timer-bar');
        if (holdingBar) holdingBar.style.display = 'none';
        if (mobileSwapTimerInterval) clearInterval(mobileSwapTimerInterval);

        switchScreen('screen-unwrap');
        document.getElementById('final-box-display').textContent = '#' + (myPlayer.box_no || '--');
        if (window.confetti) {
            window.confetti({ particleCount: 150, spread: 80, origin: { y: 0.5 } });
        }
    } else {
        const holdingBar = document.getElementById('holding-swap-timer-bar');
        if (holdingBar) holdingBar.style.display = 'none';
        if (mobileSwapTimerInterval) clearInterval(mobileSwapTimerInterval);
    }
}

let mobileSwapTimerInterval = null;

function startMobileSwapTimer() {
    if (mobileSwapTimerInterval) {
        clearInterval(mobileSwapTimerInterval);
        mobileSwapTimerInterval = null;
    }

    const swapCountdown = document.getElementById('mobile-swap-countdown');
    const holdingCountdown = document.getElementById('holding-swap-countdown');
    const holdingBar = document.getElementById('holding-swap-timer-bar');

    if (holdingBar) holdingBar.style.display = 'block';

    let timeLeft = 90;
    if (currentGame && currentGame.swap_timer_end) {
        const remaining = Math.round((new Date(currentGame.swap_timer_end).getTime() - Date.now()) / 1000);
        timeLeft = remaining > 0 ? remaining : (currentGame.swap_duration || 90);
    } else if (currentGame && currentGame.swap_duration) {
        timeLeft = parseInt(currentGame.swap_duration, 10) || 90;
    }

    const render = (s) => {
        const text = s > 0 ? `${s}s` : "TIME'S UP!";
        if (swapCountdown) swapCountdown.textContent = text;
        if (holdingCountdown) holdingCountdown.textContent = text;
    };
    render(timeLeft);

    mobileSwapTimerInterval = setInterval(() => {
        timeLeft--;
        render(timeLeft);
        if (timeLeft <= 0) {
            clearInterval(mobileSwapTimerInterval);
        }
    }, 1000);
}

async function setupQuizScreen() {
    if (activeQuizTimerInterval) {
        clearInterval(activeQuizTimerInterval);
        activeQuizTimerInterval = null;
    }

    const pin = (currentGame && currentGame.code) || 'SANTA26';
    const qList = await window.arenaBackend.getQuestions(pin);
    const roundIdx = (currentGame && currentGame.current_round ? currentGame.current_round - 1 : 0);
    const q = (qList && qList[roundIdx]) ? qList[roundIdx] : {
        prompt: "What is the most ordered beverage or snack in our office this year?",
        question_type: 'trivia',
        options: ["Cold Brew / Filter Coffee", "Masala Chai", "Green Tea", "Energy Drinks"],
        correct_option: 0,
        duration_seconds: 10
    };

    document.getElementById('mobile-quiz-prompt').textContent = q.prompt;

    const optContainer = document.getElementById('mobile-options-container');
    const tapArea = document.getElementById('mobile-speed-tap-area');
    const statusElem = document.getElementById('mobile-quiz-status');
    if (statusElem) statusElem.innerHTML = '';

    let userSelectedIdx = null;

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
            btn.innerHTML = `<span style="color: var(--gold); font-weight: 800; margin-right: 8px;">${letters[idx]}.</span> <span>${opt}</span>`;
            
            btn.onclick = () => {
                if (userSelectedIdx !== null) return; // Locked once chosen
                userSelectedIdx = idx;

                document.querySelectorAll('.btn-opt').forEach(b => b.classList.add('locked'));
                btn.classList.add('selected');

                if (statusElem) {
                    statusElem.innerHTML = '<span style="color: #38bdf8;">🔒 Answer Locked! Revealing results when timer expires...</span>';
                }

                // Show live room voting distribution percentages
                const samplePcts = [46, 27, 18, 9];
                if (idx !== 0) {
                    const temp = samplePcts[0];
                    samplePcts[0] = samplePcts[idx];
                    samplePcts[idx] = temp;
                }

                const allBtns = optContainer.querySelectorAll('.btn-opt');
                allBtns.forEach((b, i) => {
                    const pctVal = samplePcts[i] || 10;
                    const bar = document.createElement('div');
                    bar.className = 'opt-vote-bar';
                    bar.style.width = pctVal + '%';
                    b.appendChild(bar);

                    const badge = document.createElement('span');
                    badge.className = 'opt-pct-badge';
                    badge.textContent = `${pctVal}%`;
                    b.appendChild(badge);
                });
            };
            optContainer.appendChild(btn);
        });
    }

    let left = (currentGame && currentGame.quiz_duration) || q.duration_seconds || 10;
    const el = document.getElementById('mobile-quiz-timer');
    el.textContent = left + 's';
    
    activeQuizTimerInterval = setInterval(async () => {
        left--;
        el.textContent = left + 's';
        if (left <= 0) {
            clearInterval(activeQuizTimerInterval);
            activeQuizTimerInterval = null;
            
            if (q.question_type === 'speed_tap') {
                myPlayer.score = (myPlayer.score || 0) + (tapScore * 10);
                await window.arenaBackend.registerOrUpdatePlayer(pin, myPlayer);
                updateHud();
                if (statusElem) {
                    statusElem.innerHTML = `<span style="color: #4ade80;">🏁 Time's up! You tapped ${tapScore} times (+${tapScore * 10} pts)!</span>`;
                }
            } else {
                // Time's up! Reveal correct answer and update points
                const correctIdx = q.correct_option || 0;
                const allBtns = optContainer.querySelectorAll('.btn-opt');
                
                if (allBtns[correctIdx]) {
                    allBtns[correctIdx].classList.add('revealed-correct');
                }

                if (userSelectedIdx !== null) {
                    const isCorrect = (userSelectedIdx === correctIdx);
                    if (!isCorrect && allBtns[userSelectedIdx]) {
                        allBtns[userSelectedIdx].classList.add('revealed-wrong');
                    }

                    const pointsEarned = isCorrect ? 100 : 20;
                    myPlayer.score = (myPlayer.score || 0) + pointsEarned;
                    await window.arenaBackend.registerOrUpdatePlayer(pin, myPlayer);
                    updateHud();

                    if (statusElem) {
                        statusElem.innerHTML = isCorrect
                            ? '<span style="color: #4ade80; font-size: 16px;">🎉 CORRECT! +100 Points Earned!</span>'
                            : '<span style="color: #f87171; font-size: 15px;">❌ Incorrect! +20 Participation Points.</span>';
                    }
                    if (navigator.vibrate) navigator.vibrate(isCorrect ? [100, 50, 100] : [200]);
                } else {
                    if (statusElem) {
                        statusElem.innerHTML = '<span style="color: #fbbf24; font-size: 15px;">⌛ Time\'s up! No answer recorded.</span>';
                    }
                }
            }
        }
    }, 1000);
}

function renderSwapTargets(filter = '') {
    const myBoxDisplay = document.getElementById('swap-my-current-box');
    if (myBoxDisplay && myPlayer) {
        myBoxDisplay.textContent = myPlayer.box_no ? '#' + myPlayer.box_no : '#--';
    }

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
        alert("⚠️ Swap Notice: " + (err.message || "Failed to execute swap"));
        // Re-render freshest targets so player can choose someone else without losing their pass
        const pin = (currentGame && currentGame.code) || 'SANTA26';
        allPlayers = await window.arenaBackend.getPlayers(pin);
        renderSwapTargets();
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
            const roundChanged = !lastKnownRound || (payload && payload.current_round !== lastKnownRound);
            const phaseChanged = !lastKnownPhase || (payload && payload.status !== lastKnownPhase);
            currentGame = payload;
            if (roundChanged || phaseChanged) {
                lastKnownPhase = payload.status;
                lastKnownRound = payload.current_round;
                handlePhaseTransition(currentGame.status);
            }
        }
    });
}

let toastTimeout = null;
function triggerSwapAlarm(oldBox, newBox) {
    const toast = document.getElementById('swap-alarm-toast');
    if (!toast) return;
    document.getElementById('alarm-old-box').textContent = '#' + oldBox;
    document.getElementById('alarm-new-box').textContent = '#' + newBox;
    toast.style.display = 'block';
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        toast.style.display = 'none';
    }, 6000);

    toast.onclick = () => {
        toast.style.display = 'none';
        if (toastTimeout) clearTimeout(toastTimeout);
    };
}
