/**
 * White Elephant Arena - Unified Supabase Realtime & Offline/Demo Client
 * Supports live Supabase or robust multi-tab browser sync
 * (BroadcastChannel + window.addEventListener('storage') + fallback polling)
 * Works across regular tabs, incognito windows, or local file:// protocols!
 */

const STORAGE_KEY_PREFIX = 'we_arena_';

class ArenaBackend {
    constructor() {
        this.supabase = null;
        this.gameCode = 'SANTA26';
        this.listeners = [];
        this.isLocalMode = true;
        this.initSupabaseIfConfigured();
        this.setupLocalSyncEngine();
    }

    initSupabaseIfConfigured() {
        try {
            const url = localStorage.getItem('we_supabase_url') || window.SUPABASE_URL;
            const key = localStorage.getItem('we_supabase_anon_key') || window.SUPABASE_ANON_KEY;
            if (url && key && window.supabase) {
                this.supabase = window.supabase.createClient(url, key);
                this.isLocalMode = false;
            }
        } catch (e) {
            console.warn('Supabase init failed, falling back to local mode', e);
            this.isLocalMode = true;
        }
    }

    setupLocalSyncEngine() {
        // 1. BroadcastChannel (modern tabs in same origin)
        try {
            this.broadcast = new BroadcastChannel('we_arena_local_channel');
            this.broadcast.onmessage = (event) => {
                if (event && event.data) {
                    this.notifyListeners(event.data.type, event.data.payload);
                }
            };
        } catch (e) {
            console.warn('BroadcastChannel not available in this context');
        }

        // 2. Storage event listener (fires across tabs whenever localStorage changes)
        window.addEventListener('storage', (event) => {
            if (!event.key || !event.key.startsWith(STORAGE_KEY_PREFIX)) return;
            try {
                const val = event.newValue ? JSON.parse(event.newValue) : null;
                if (event.key.includes('game_')) {
                    this.notifyListeners('GAME_UPDATED', val);
                } else if (event.key.includes('players_')) {
                    this.notifyListeners('PLAYERS_UPDATED', val);
                } else if (event.key.includes('swaps_')) {
                    this.notifyListeners('SWAPS_UPDATED', val);
                }
            } catch (err) {
                console.error('Storage sync error:', err);
            }
        });

        // 3. Robust 1-second interval heartbeat to guarantee zero missed states
        let lastGameJSON = '';
        let lastPlayersJSON = '';
        setInterval(() => {
            if (!this.isLocalMode) return;
            const curGame = localStorage.getItem(STORAGE_KEY_PREFIX + 'game_' + this.gameCode);
            if (curGame && curGame !== lastGameJSON) {
                lastGameJSON = curGame;
                this.notifyListeners('GAME_UPDATED', JSON.parse(curGame));
            }
            const curPlayers = localStorage.getItem(STORAGE_KEY_PREFIX + 'players_' + this.gameCode);
            if (curPlayers && curPlayers !== lastPlayersJSON) {
                lastPlayersJSON = curPlayers;
                this.notifyListeners('PLAYERS_UPDATED', JSON.parse(curPlayers));
            }
        }, 800);
    }

    onUpdate(callback) {
        this.listeners.push(callback);
    }

    notifyListeners(type, payload) {
        this.listeners.forEach(cb => {
            try { cb(type, payload); } catch (e) { console.error('Listener err', e); }
        });
    }

    broadcastLocal(type, payload) {
        if (this.broadcast) {
            try { this.broadcast.postMessage({ type, payload }); } catch (e) {}
        }
        this.notifyListeners(type, payload);
    }

    // --- GAME ACTIONS ---
    async getGame(code) {
        this.gameCode = code;
        if (this.isLocalMode) {
            const raw = localStorage.getItem(STORAGE_KEY_PREFIX + 'game_' + code);
            return raw ? JSON.parse(raw) : null;
        }
        const { data, error } = await this.supabase
            .from('we_games')
            .select('*')
            .eq('code', code)
            .single();
        if (error) console.warn('Supabase getGame:', error.message);
        return data;
    }

    async saveGame(game) {
        this.gameCode = game.code;
        game.updated_at = new Date().toISOString();
        if (this.isLocalMode) {
            localStorage.setItem(STORAGE_KEY_PREFIX + 'game_' + game.code, JSON.stringify(game));
            this.broadcastLocal('GAME_UPDATED', game);
            return game;
        }
        const { data, error } = await this.supabase
            .from('we_games')
            .upsert(game, { onConflict: 'code' })
            .select()
            .single();
        if (error) throw error;
        return data;
    }

    // Default questions loaded automatically so every page sees the exact same questions
    getDefaultQuestions() {
        return [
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
    }

    // --- QUESTIONS BANK ---
    async getQuestions(gameCode) {
        if (this.isLocalMode) {
            const raw = localStorage.getItem(STORAGE_KEY_PREFIX + 'questions_' + gameCode);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.length > 0) return parsed;
            }
            const defaults = this.getDefaultQuestions();
            localStorage.setItem(STORAGE_KEY_PREFIX + 'questions_' + gameCode, JSON.stringify(defaults));
            return defaults;
        }
        const { data } = await this.supabase
            .from('we_questions')
            .select('*')
            .eq('game_code', gameCode)
            .order('round_number', { ascending: true });
        return (data && data.length > 0) ? data : this.getDefaultQuestions();
    }

    async saveQuestions(gameCode, questions) {
        if (this.isLocalMode) {
            localStorage.setItem(STORAGE_KEY_PREFIX + 'questions_' + gameCode, JSON.stringify(questions));
            this.broadcastLocal('QUESTIONS_UPDATED', questions);
            return questions;
        }
        await this.supabase.from('we_questions').delete().eq('game_code', gameCode);
        const { data, error } = await this.supabase.from('we_questions').insert(questions).select();
        if (error) throw error;
        return data;
    }

    // --- PLAYERS ---
    async getPlayers(gameCode) {
        if (this.isLocalMode) {
            const raw = localStorage.getItem(STORAGE_KEY_PREFIX + 'players_' + gameCode);
            return raw ? JSON.parse(raw) : [];
        }
        const { data } = await this.supabase
            .from('we_players')
            .select('*')
            .eq('game_code', gameCode)
            .order('score', { ascending: false });
        return data || [];
    }

    async registerOrUpdatePlayer(gameCode, player) {
        if (this.isLocalMode) {
            let players = await this.getPlayers(gameCode);
            const idx = players.findIndex(p => p.id === player.id || (p.name && player.name && p.name.toLowerCase() === player.name.toLowerCase()));
            if (idx >= 0) {
                players[idx] = { ...players[idx], ...player };
            } else {
                player.id = player.id || 'p_' + Math.random().toString(36).substr(2, 9);
                player.game_code = gameCode;
                player.score = player.score || 0;
                player.created_at = new Date().toISOString();
                players.push(player);
            }
            localStorage.setItem(STORAGE_KEY_PREFIX + 'players_' + gameCode, JSON.stringify(players));
            this.broadcastLocal('PLAYERS_UPDATED', players);
            return player;
        }
        const { data, error } = await this.supabase
            .from('we_players')
            .upsert(player, { onConflict: 'game_code,name' })
            .select()
            .single();
        if (error) throw error;
        return data;
    }

    // --- SWAP TRANSACTIONS ---
    async executeSwap(gameCode, initiatorId, targetId, roundNumber) {
        let players = await this.getPlayers(gameCode);
        const initPlayer = players.find(p => p.id === initiatorId);
        const targetPlayer = players.find(p => p.id === targetId);

        if (!initPlayer || !targetPlayer) throw new Error("Player not found in roster");
        if (targetPlayer.shield_active) throw new Error("Target player has an active Immunity Shield!");
        if (!initPlayer.box_no || !targetPlayer.box_no) throw new Error("Both players must hold boxes to swap!");

        // Anti-immediate-revenge rule: Cannot steal from the person who just stole your exact box this round
        let swaps = JSON.parse(localStorage.getItem(STORAGE_KEY_PREFIX + 'swaps_' + gameCode) || '[]');
        const immediateRevenge = swaps.find(s => s.round === roundNumber && s.initiator_name === targetPlayer.name && s.target_name === initPlayer.name);
        if (immediateRevenge) {
            throw new Error(`Holiday Rule: You cannot immediately steal back from ${targetPlayer.name} in the same round! Pick another colleague.`);
        }

        // Swap the box numbers
        const boxA = initPlayer.box_no;
        const boxB = targetPlayer.box_no;

        initPlayer.box_no = boxB;
        initPlayer.active_power = 'NONE';
        initPlayer.swaps_made = (initPlayer.swaps_made || 0) + 1;

        targetPlayer.box_no = boxA;
        targetPlayer.times_stolen_from = (targetPlayer.times_stolen_from || 0) + 1;

        const swapRecord = {
            id: 'swap_' + Date.now(),
            game_code: gameCode,
            round: roundNumber,
            initiator_name: initPlayer.name,
            target_name: targetPlayer.name,
            initiator_box: boxB,
            target_box: boxA,
            timestamp: new Date().toISOString()
        };

        if (this.isLocalMode) {
            localStorage.setItem(STORAGE_KEY_PREFIX + 'players_' + gameCode, JSON.stringify(players));
            swaps.unshift(swapRecord);
            localStorage.setItem(STORAGE_KEY_PREFIX + 'swaps_' + gameCode, JSON.stringify(swaps));

            this.broadcastLocal('SWAP_EXECUTED', swapRecord);
            this.broadcastLocal('PLAYERS_UPDATED', players);
            return swapRecord;
        }

        // Live Supabase path
        await this.supabase.from('we_players').upsert([initPlayer, targetPlayer]);
        await this.supabase.from('we_swaps').insert(swapRecord);
        return swapRecord;
    }

    async getSwaps(gameCode) {
        if (this.isLocalMode) {
            return JSON.parse(localStorage.getItem(STORAGE_KEY_PREFIX + 'swaps_' + gameCode) || '[]');
        }
        const { data, error } = await this.supabase
            .from('we_swaps')
            .select('*')
            .eq('game_code', gameCode)
            .order('timestamp', { ascending: false });
        if (error) return [];
        return data || [];
    }
}

window.arenaBackend = new ArenaBackend();
