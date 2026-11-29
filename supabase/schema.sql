-- White Elephant Arena: Schema for Scalable Office Holiday Gifting (40 - 200+ Players)
-- Designed for PostgreSQL / Supabase Realtime

-- 1. Games (Rooms) Table
CREATE TABLE IF NOT EXISTS we_games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(16) UNIQUE NOT NULL,             -- e.g. 'SANTA26'
    title VARCHAR(120) NOT NULL DEFAULT 'Holiday White Elephant Heist',
    admin_pin VARCHAR(32) NOT NULL DEFAULT '1234', -- Organizer unlock PIN
    status VARCHAR(32) NOT NULL DEFAULT 'SETUP',   -- 'SETUP', 'CLAIMING', 'ROUND_QUIZ', 'ROUND_SWAP', 'REVEAL', 'FINISHED'
    current_round INT NOT NULL DEFAULT 0,
    total_rounds INT NOT NULL DEFAULT 3,
    active_question_id UUID NULL,
    question_timer_end TIMESTAMPTZ NULL,
    swap_timer_end TIMESTAMPTZ NULL,
    sponsor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sponsor_boxes JSONB NOT NULL DEFAULT '[]'::jsonb, -- e.g. [{"box": 12, "prize": "AirPods Pro", "clue": "Tech accessory"}]
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Questions / Challenge Bank
CREATE TABLE IF NOT EXISTS we_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL REFERENCES we_games(id) ON DELETE CASCADE,
    round_number INT NOT NULL DEFAULT 1,
    question_type VARCHAR(32) NOT NULL DEFAULT 'trivia', -- 'trivia', 'emoji', 'speed_tap'
    prompt TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,         -- ["Option A", "Option B", "Option C", "Option D"]
    correct_option INT NOT NULL DEFAULT 0,              -- 0-indexed correct answer
    duration_seconds INT NOT NULL DEFAULT 30,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Players Table
CREATE TABLE IF NOT EXISTS we_players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL REFERENCES we_games(id) ON DELETE CASCADE,
    name VARCHAR(64) NOT NULL,
    avatar_seed VARCHAR(32) NOT NULL DEFAULT 'rudolph',
    box_no INT NULL,                                   -- Claimed box number (1 to N)
    score INT NOT NULL DEFAULT 0,
    last_answer INT NULL,
    last_answer_time_ms INT NULL,
    active_power VARCHAR(32) NOT NULL DEFAULT 'NONE',  -- 'SWAP_PASS', 'SHIELD', 'NONE'
    shield_active BOOLEAN NOT NULL DEFAULT FALSE,
    swaps_made INT NOT NULL DEFAULT 0,
    times_stolen_from INT NOT NULL DEFAULT 0,
    is_online BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_game_box UNIQUE (game_id, box_no),
    CONSTRAINT unique_game_name UNIQUE (game_id, name)
);

-- 4. Swaps History / Live Feed
CREATE TABLE IF NOT EXISTS we_swaps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL REFERENCES we_games(id) ON DELETE CASCADE,
    round_number INT NOT NULL DEFAULT 1,
    initiator_player_id UUID NOT NULL REFERENCES we_players(id) ON DELETE CASCADE,
    initiator_name VARCHAR(64) NOT NULL,
    target_player_id UUID NOT NULL REFERENCES we_players(id) ON DELETE CASCADE,
    target_name VARCHAR(64) NOT NULL,
    initiator_old_box INT NOT NULL,
    target_old_box INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Realtime Publication Enablement
ALTER PUBLICATION supabase_realtime ADD TABLE we_games;
ALTER PUBLICATION supabase_realtime ADD TABLE we_players;
ALTER PUBLICATION supabase_realtime ADD TABLE we_swaps;
