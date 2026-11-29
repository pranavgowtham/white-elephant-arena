/**
 * White Elephant Arena - Unified Supabase Realtime & Offline/Demo Client
 * Supports live Supabase or instant local browser-sync (BroadcastChannel/localStorage)
 * so organizers can test and rehearse without needing live internet or database setup!
 */

const STORAGE_KEY_PREFIX = 'we_arena_';

class ArenaBackend {
    constructor() {
        this.supabase = null;
        this.gameCode = null;
        this.channel = null;
        this.listeners = [];
        this.isLocalMode = true; // Defaults to instant local sync if Supabase keys not set
        this.initSupabaseIfConfigured();
    }

    initSupabaseIfConfigured() {
        const url = localStorage.getItem('we_supabase_url') || window.SUPABASE_URL;
        const key = localStorage.getItem('we_supabase_anon_key') || window.SUPABASE_ANON_KEY;
        if (url && key && window.supabase) {
            this.supabase = window.supabase.createClient(url, key);
            this.isLocalMode = false;
        } else {
            this.isLocalMode = true;
            this.broadcast = new BroadcastChannel('we_arena_local_channel');
            this.broadcast.onmessage = (event) => {
                this.notifyListeners(event.data.type, event.data.payload);
            };
        }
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
            this.broadcast.postMessage({ type, payload });
        }
        this.notifyListeners(type, payload);
    }

    // --- GAME ACTIONS ---
    async getGame(code) {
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

    // --- QUESTIONS BANK ---
    async getQuestions(gameCode) {
        if (this.isLocalMode) {
            const raw = localStorage.getItem(STORAGE_KEY_PREFIX + 'questions_' + gameCode);
            return raw ? JSON.parse(raw) : [];
        }
        const { data } = await this.supabase
            .from('we_questions')
            .select('*')
            .eq('game_code', gameCode)
            .order('round_number', { ascending: true });
        return data || [];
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
            const idx = players.findIndex(p => p.id === player.id || p.name.toLowerCase() === player.name.toLowerCase());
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

        if (!initPlayer || !targetPlayer) throw new Error("Player not found");
        if (targetPlayer.shield_active) throw new Error("Target player has an active Immunity Shield!");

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
            initiator_box: boxB, // now holds
            target_box: boxA,    // now holds
            timestamp: new Date().toISOString()
        };

        if (this.isLocalMode) {
            localStorage.setItem(STORAGE_KEY_PREFIX + 'players_' + gameCode, JSON.stringify(players));
            let swaps = JSON.parse(localStorage.getItem(STORAGE_KEY_PREFIX + 'swaps_' + gameCode) || '[]');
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
}

window.arenaBackend = new ArenaBackend();
