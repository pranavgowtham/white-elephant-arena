/**
 * Admin / Pre-Game Setup & Live Controller Logic
 */

let currentGame = {
    code: 'SANTA26',
    title: 'Holiday Mega White Elephant Heist',
    admin_pin: '1234',
    status: 'CLAIMING',
    current_round: 1,
    total_rounds: 3,
    sponsor_enabled: false,
    sponsor_boxes: []
};

let questions = [];
let players = [];
let swaps = [];

// Sample Questions Preset
const SAMPLE_PRESET_QUESTIONS = [
    {
        round_number: 1,
        question_type: 'trivia',
        prompt: "What is the most ordered beverage or snack in our office this year?",
        options: ["Cold Brew / Filter Coffee", "Masala Chai", "Green Tea", "Energy Drinks"],
        correct_option: 0,
        duration_seconds: 30
    },
    {
        round_number: 2,
        question_type: 'emoji',
        prompt: "Holiday Movie Decoder: 🏠 ✈️ 😱 👦",
        options: ["Home Alone", "Die Hard", "The Polar Express", "Elf"],
        correct_option: 0,
        duration_seconds: 30
    },
    {
        round_number: 3,
        question_type: 'speed_tap',
        prompt: "🎄 Jingle Speed Race! Tap the Golden Bell as fast as you can for 15 seconds!",
        options: ["Tap Fast", "Tap Fast", "Tap Fast", "Tap Fast"],
        correct_option: 0,
        duration_seconds: 15
    }
];

document.addEventListener('DOMContentLoaded', async () => {
    initTabs();
    initSponsorToggle();
    await loadExistingData();
    setupEventListeners();
    listenToBackendUpdates();
});

function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            const target = btn.getAttribute('data-tab');
            document.getElementById(target).classList.add('active');
        });
    });
}

function initSponsorToggle() {
    const toggle = document.getElementById('toggle-sponsors');
    const fields = document.getElementById('sponsor-fields');
    toggle.addEventListener('change', () => {
        fields.style.display = toggle.checked ? 'block' : 'none';
        if (toggle.checked && (!currentGame.sponsor_boxes || currentGame.sponsor_boxes.length === 0)) {
            addSponsorRow(12, 'AirPods / Tech Hamper', 'Electronics');
        }
    });
}

function addSponsorRow(boxNo = '', prize = '', clue = '') {
    const list = document.getElementById('sponsor-list');
    const row = document.createElement('div');
    row.className = 'form-row sponsor-row';
    row.innerHTML = `
        <div class="form-group" style="max-width: 140px;">
            <label>Box Number</label>
            <input type="text" class="sponsor-box-num" value="${boxNo}" placeholder="e.g. 12">
        </div>
        <div class="form-group">
            <label>Prize / Item Name</label>
            <input type="text" class="sponsor-prize-name" value="${prize}" placeholder="e.g. Bose Headphones">
        </div>
        <div class="form-group">
            <label>Radar Clue / Category</label>
            <input type="text" class="sponsor-clue" value="${clue}" placeholder="e.g. Gadget / Tech">
        </div>
        <button type="button" class="btn btn-outline-danger btn-sm" style="align-self: flex-end; margin-bottom: 14px;" onclick="this.parentElement.remove()">✕</button>
    `;
    list.appendChild(row);
}

function renderQuestions() {
    const container = document.getElementById('questions-list');
    container.innerHTML = '';
    if (questions.length === 0) {
        container.innerHTML = '<p class="muted">No questions added yet. Click "+ Add Custom Question" or load presets.</p>';
        return;
    }

    questions.forEach((q, idx) => {
        q.round_number = idx + 1;
        const item = document.createElement('div');
        item.className = 'question-item';
        item.innerHTML = `
            <div class="question-item-header">
                <strong>Round ${q.round_number}: ${(q.question_type || 'TRIVIA').toUpperCase()}</strong>
                <button type="button" class="btn btn-outline-danger btn-sm" onclick="removeQuestion(${idx})">Delete</button>
            </div>
            <div class="form-group">
                <label>Question Prompt / Riddle</label>
                <input type="text" class="q-prompt" value="${q.prompt}" onchange="updateQuestion(${idx}, 'prompt', this.value)">
            </div>
            ${q.question_type !== 'speed_tap' ? `
            <div class="options-grid">
                ${(q.options || []).map((opt, oIdx) => `
                    <input type="text" value="${opt}" placeholder="Option ${oIdx + 1}" onchange="updateOption(${idx}, ${oIdx}, this.value)">
                `).join('')}
            </div>
            ` : '<p class="small-tip">Speed tap challenges are pure reaction tests on mobile screens.</p>'}
        `;
        container.appendChild(item);
    });
}

window.updateQuestion = (idx, field, val) => {
    questions[idx][field] = val;
};

window.updateOption = (qIdx, oIdx, val) => {
    questions[qIdx].options[oIdx] = val;
};

window.removeQuestion = (idx) => {
    questions.splice(idx, 1);
    renderQuestions();
};

function addCustomQuestion() {
    questions.push({
        round_number: questions.length + 1,
        question_type: 'trivia',
        prompt: 'New Question...',
        options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
        correct_option: 0,
        duration_seconds: 30
    });
    renderQuestions();
}

async function loadExistingData() {
    const code = document.getElementById('game-code').value.trim() || 'SANTA26';
    const game = await window.arenaBackend.getGame(code);
    if (game) {
        currentGame = game;
        document.getElementById('game-title').value = game.title || '';
        document.getElementById('admin-pin').value = game.admin_pin || '1234';
        document.getElementById('toggle-sponsors').checked = !!game.sponsor_enabled;
        document.getElementById('sponsor-fields').style.display = game.sponsor_enabled ? 'block' : 'none';
        
        document.getElementById('sponsor-list').innerHTML = '';
        (game.sponsor_boxes || []).forEach(b => addSponsorRow(b.box, b.prize, b.clue));
    }

    questions = await window.arenaBackend.getQuestions(code);
    if (questions.length === 0) {
        questions = [...SAMPLE_PRESET_QUESTIONS];
    }
    renderQuestions();

    players = await window.arenaBackend.getPlayers(code);
    renderRoster();
    updateLiveDisplays();
}

function renderRoster() {
    const tbody = document.getElementById('roster-tbody');
    document.getElementById('roster-count').textContent = players.length;
    document.getElementById('player-count-badge').textContent = players.length;

    if (!players || players.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center muted">No players checked in yet.</td></tr>';
        return;
    }

    tbody.innerHTML = players.map((p, i) => `
        <tr>
            <td>${i + 1}</td>
            <td><strong>${p.name}</strong></td>
            <td><span class="box-badge">${p.box_no ? '#' + p.box_no : 'None'}</span></td>
            <td>${p.score || 0}</td>
            <td>${p.active_power || 'NONE'}</td>
            <td>${p.shield_active ? '🛡️ Shielded' : '—'}</td>
            <td>
                <button class="btn btn-outline-danger btn-sm" onclick="removePlayer('${p.id}')">Remove</button>
            </td>
        </tr>
    `).join('');
}

window.removePlayer = async (id) => {
    players = players.filter(p => p.id !== id);
    localStorage.setItem('we_arena_players_' + currentGame.code, JSON.stringify(players));
    window.arenaBackend.broadcastLocal('PLAYERS_UPDATED', players);
    renderRoster();
};

function updateLiveDisplays() {
    document.getElementById('live-phase-display').textContent = currentGame.status || 'CLAIMING';
    document.getElementById('live-round-display').textContent = `Round ${currentGame.current_round || 1} of ${currentGame.total_rounds || 3}`;
    
    const roundSelect = document.getElementById('select-current-round');
    if (roundSelect) {
        roundSelect.value = currentGame.current_round || 1;
    }

    // Highlight active phase button
    document.querySelectorAll('.phase-nav-btn').forEach(btn => {
        if (btn.dataset.phase === currentGame.status) {
            btn.classList.add('phase-active');
        } else {
            btn.classList.remove('phase-active');
        }
    });
}

function setupEventListeners() {
    document.getElementById('btn-add-sponsor').addEventListener('click', () => addSponsorRow());
    document.getElementById('btn-add-question').addEventListener('click', addCustomQuestion);
    document.getElementById('btn-load-sample-quiz').addEventListener('click', () => {
        questions = [...SAMPLE_PRESET_QUESTIONS];
        renderQuestions();
    });

    document.getElementById('btn-save-pregame').addEventListener('click', async () => {
        const title = document.getElementById('game-title').value;
        const code = document.getElementById('game-code').value.trim().toUpperCase();
        const pin = document.getElementById('admin-pin').value;
        const sponsorEnabled = document.getElementById('toggle-sponsors').checked;

        const sponsorBoxes = [];
        document.querySelectorAll('.sponsor-row').forEach(row => {
            const bNum = row.querySelector('.sponsor-box-num').value.trim();
            const bPrize = row.querySelector('.sponsor-prize-name').value.trim();
            const bClue = row.querySelector('.sponsor-clue').value.trim();
            if (bNum) {
                sponsorBoxes.push({ box: parseInt(bNum, 10), prize: bPrize, clue: bClue });
            }
        });

        currentGame = {
            ...currentGame,
            code,
            title,
            admin_pin: pin,
            sponsor_enabled: sponsorEnabled,
            sponsor_boxes: sponsorBoxes,
            total_rounds: questions.length || 3
        };

        await window.arenaBackend.saveGame(currentGame);
        await window.arenaBackend.saveQuestions(code, questions);

        const statusMsg = document.getElementById('save-status-msg');
        statusMsg.textContent = '✓ Saved successfully!';
        setTimeout(() => { statusMsg.textContent = ''; }, 3000);
    });

    // Round Selector
    const roundSelect = document.getElementById('select-current-round');
    if (roundSelect) {
        roundSelect.addEventListener('change', async (e) => {
            currentGame.current_round = parseInt(e.target.value, 10);
            await window.arenaBackend.saveGame(currentGame);
            updateLiveDisplays();
        });
    }

    // Step 1: Open Lobby / Claiming
    document.getElementById('btn-phase-claiming').addEventListener('click', async () => {
        currentGame.status = 'CLAIMING';
        await window.arenaBackend.saveGame(currentGame);
        updateLiveDisplays();
    });

    // Step 2: Launch Round Quiz
    document.getElementById('btn-phase-quiz').addEventListener('click', async () => {
        const durationSec = parseInt(document.getElementById('select-quiz-duration').value, 10) || 10;
        currentGame.status = 'ROUND_QUIZ';
        currentGame.quiz_duration = durationSec;
        currentGame.question_timer_end = new Date(Date.now() + durationSec * 1000).toISOString();
        await window.arenaBackend.saveGame(currentGame);
        updateLiveDisplays();
    });

    // Step 3: Reveal Leaderboard & Powers
    const btnLeaderboard = document.getElementById('btn-phase-leaderboard');
    if (btnLeaderboard) {
        btnLeaderboard.addEventListener('click', async () => {
            currentGame.status = 'ROUND_LEADERBOARD';
            
            // Fetch freshest players list from storage
            players = await window.arenaBackend.getPlayers(currentGame.code);

            if (players.length > 0) {
                // Sort by score descending
                const sorted = [...players].sort((a,b) => (b.score || 0) - (a.score || 0));
                // Top 30% or at least top 2 get swap pass
                const swapCount = Math.max(2, Math.ceil(sorted.length * 0.3));
                sorted.forEach((p, idx) => {
                    if (idx < swapCount) {
                        p.active_power = 'SWAP_PASS';
                        p.shield_active = false;
                    } else if (idx < Math.ceil(swapCount * 1.5)) {
                        p.shield_active = true;
                        p.active_power = 'NONE';
                    } else {
                        p.active_power = 'NONE';
                        p.shield_active = false;
                    }
                });
                players = sorted;
                localStorage.setItem('we_arena_players_' + currentGame.code, JSON.stringify(players));
                window.arenaBackend.broadcastLocal('PLAYERS_UPDATED', players);
                renderRoster();
            }

            await window.arenaBackend.saveGame(currentGame);
            updateLiveDisplays();
        });
    }

    // Step 4: Open Swap Window
    document.getElementById('btn-phase-swap').addEventListener('click', async () => {
        currentGame.status = 'ROUND_SWAP';
        currentGame.swap_timer_end = new Date(Date.now() + 90000).toISOString();
        await window.arenaBackend.saveGame(currentGame);
        updateLiveDisplays();
    });

    // Helper: Simulate Bot Swap
    const btnSimSwap = document.getElementById('btn-sim-swap');
    if (btnSimSwap) {
        btnSimSwap.addEventListener('click', async () => {
            players = await window.arenaBackend.getPlayers(currentGame.code);
            const eligible = players.filter(p => p.box_no && !p.shield_active);
            if (eligible.length < 2) {
                alert("Need at least 2 players with claimed boxes to simulate a swap!");
                return;
            }
            // Pick two distinct players
            const p1 = eligible[0];
            const p2 = eligible[1];
            try {
                const swap = await window.arenaBackend.executeSwap(currentGame.code, p1.id, p2.id, currentGame.current_round || 1);
                players = await window.arenaBackend.getPlayers(currentGame.code);
                renderRoster();
                logSwap(swap);
            } catch (err) {
                alert("Simulated swap failed: " + err.message);
            }
        });
    }

    // Step 4: Advance to Next Round
    document.getElementById('btn-next-round').addEventListener('click', async () => {
        if (currentGame.current_round < (currentGame.total_rounds || 3)) {
            currentGame.current_round += 1;
            currentGame.status = 'CLAIMING'; // Return to intermission/holding
            await window.arenaBackend.saveGame(currentGame);
            updateLiveDisplays();
            alert(`Moved to Round ${currentGame.current_round}! Click "Launch Quiz" when ready.`);
        } else {
            alert("This is the final round! You can now trigger the Grand Unwrap!");
        }
    });

    // Chaos Wheel
    document.getElementById('btn-phase-chaos').addEventListener('click', async () => {
        currentGame.status = 'CHAOS_WHEEL';
        await window.arenaBackend.saveGame(currentGame);
        updateLiveDisplays();
    });

    // Grant Underdog Steals (Bottom 50% of players who haven't benefited earn a swap pass)
    const btnUnderdogs = document.getElementById('btn-grant-underdogs');
    if (btnUnderdogs) {
        btnUnderdogs.addEventListener('click', async () => {
            players = await window.arenaBackend.getPlayers(currentGame.code);
            if (players.length === 0) {
                alert("No players registered yet.");
                return;
            }
            // Sort players by score ascending (lowest score first)
            const sorted = [...players].sort((a, b) => (a.score || 0) - (b.score || 0));
            const half = Math.ceil(sorted.length / 2);
            const underdogIds = new Set(sorted.slice(0, half).map(p => p.id));
            
            let grantedCount = 0;
            for (let p of players) {
                if (underdogIds.has(p.id)) {
                    p.active_power = 'SWAP_PASS';
                    p.shield_active = false;
                    grantedCount++;
                }
            }
            localStorage.setItem('we_arena_players_' + currentGame.code, JSON.stringify(players));
            window.arenaBackend.broadcastLocal('PLAYERS_UPDATED', players);
            renderRoster();
            alert(`🌪 Underdog Revenge Activated! Granted Swap Passes to the bottom ${grantedCount} players (lowest 50% scores) who hadn't gotten a chance to trade!`);
        });
    }

    // Reveal
    document.getElementById('btn-phase-reveal').addEventListener('click', async () => {
        if (confirm("Are you ready to lock all boxes and trigger the Grand Unwrapping Countdown?")) {
            currentGame.status = 'REVEAL';
            await window.arenaBackend.saveGame(currentGame);
            updateLiveDisplays();
        }
    });

    // Simulate exactly 10 Players
    document.getElementById('btn-simulate-players').addEventListener('click', async () => {
        const sampleNames = ['Aarav', 'Diya', 'Rohan', 'Priya', 'Vikram', 'Ananya', 'Kavita', 'Sanjay', 'Neha', 'Arjun'];
        const existingBoxes = new Set(players.map(p => p.box_no));
        let nextBox = 1;

        for (let name of sampleNames) {
            while (existingBoxes.has(nextBox)) nextBox++;
            await window.arenaBackend.registerOrUpdatePlayer(currentGame.code, {
                name: name,
                box_no: nextBox,
                score: Math.floor(Math.random() * 80) // 0 to 80 points so active user answering 100 easily wins top rank!
            });
            existingBoxes.add(nextBox);
        }
        players = await window.arenaBackend.getPlayers(currentGame.code);
        renderRoster();
    });

    // RESET GAME (Clears previous session state completely)
    document.getElementById('btn-reset-session').addEventListener('click', async () => {
        if (confirm("Reset everything to a brand new game? This clears all players, claimed boxes, and resets to Round 1.")) {
            players = [];
            localStorage.setItem('we_arena_players_' + currentGame.code, '[]');
            localStorage.setItem('we_arena_swaps_' + currentGame.code, '[]');
            localStorage.removeItem('we_local_player');
            currentGame.status = 'CLAIMING';
            currentGame.current_round = 1;
            await window.arenaBackend.saveGame(currentGame);
            window.arenaBackend.broadcastLocal('PLAYERS_UPDATED', players);
            window.arenaBackend.broadcastLocal('GAME_UPDATED', currentGame);
            const swapLog = document.getElementById('live-swaps-log');
            if (swapLog) {
                swapLog.innerHTML = '<div class="log-empty">No swaps executed yet. When players trade, they will appear here live!</div>';
            }
            renderRoster();
            updateLiveDisplays();
            alert("✓ Session reset! All tabs are now in a fresh Round 1 state.");
        }
    });

    document.getElementById('btn-clear-players').addEventListener('click', async () => {
        if (confirm("Clear all checked-in players?")) {
            players = [];
            localStorage.setItem('we_arena_players_' + currentGame.code, '[]');
            window.arenaBackend.broadcastLocal('PLAYERS_UPDATED', players);
            renderRoster();
        }
    });
}

function listenToBackendUpdates() {
    window.arenaBackend.onUpdate((type, payload) => {
        if (type === 'PLAYERS_UPDATED') {
            players = payload;
            renderRoster();
        } else if (type === 'SWAP_EXECUTED') {
            logSwap(payload);
        } else if (type === 'GAME_UPDATED') {
            currentGame = payload;
            updateLiveDisplays();
        }
    });
}

function logSwap(swap) {
    const log = document.getElementById('live-swaps-log');
    const empty = log.querySelector('.log-empty');
    if (empty) empty.remove();

    const item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = `<strong>${swap.initiator_name}</strong> swapped Box <strong>#${swap.target_box}</strong> with <strong>${swap.target_name}</strong> (who now has Box #${swap.initiator_box})`;
    log.prepend(item);
}
