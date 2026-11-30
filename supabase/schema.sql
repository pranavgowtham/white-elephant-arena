-- White Elephant Arena: Production Schema for Real-Time Multi-Player Gifting
-- Designed for 100% compatibility with Supabase Realtime & anon client

-- 1. Games Table
CREATE TABLE IF NOT EXISTS we_games (
    code VARCHAR(32) PRIMARY KEY,
    title VARCHAR(120) NOT NULL DEFAULT 'Holiday White Elephant Heist',
    admin_pin VARCHAR(32) NOT NULL DEFAULT '1234',
    status VARCHAR(32) NOT NULL DEFAULT 'SETUP',
    current_round INT NOT NULL DEFAULT 1,
    total_rounds INT NOT NULL DEFAULT 3,
    quiz_duration INT NOT NULL DEFAULT 10,
    swap_duration INT NOT NULL DEFAULT 60,
    question_timer_end TIMESTAMPTZ NULL,
    swap_timer_end TIMESTAMPTZ NULL,
    sponsor_boxes JSONB NOT NULL DEFAULT '[]'::jsonb,
    chaos_twists JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Questions Bank
CREATE TABLE IF NOT EXISTS we_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_code VARCHAR(32) NOT NULL REFERENCES we_games(code) ON DELETE CASCADE,
    round_number INT NOT NULL DEFAULT 1,
    question_type VARCHAR(32) NOT NULL DEFAULT 'trivia',
    prompt TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_option INT NOT NULL DEFAULT 0,
    duration_seconds INT NOT NULL DEFAULT 10,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Players Table
CREATE TABLE IF NOT EXISTS we_players (
    id VARCHAR(64) PRIMARY KEY,
    game_code VARCHAR(32) NOT NULL REFERENCES we_games(code) ON DELETE CASCADE,
    name VARCHAR(64) NOT NULL,
    avatar_seed VARCHAR(32) NOT NULL DEFAULT 'rudolph',
    box_no INT NULL,
    score INT NOT NULL DEFAULT 0,
    active_power VARCHAR(32) NOT NULL DEFAULT 'NONE',
    shield_active BOOLEAN NOT NULL DEFAULT FALSE,
    swaps_made INT NOT NULL DEFAULT 0,
    times_stolen_from INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_game_name UNIQUE (game_code, name)
);

-- 4. Swaps Table
CREATE TABLE IF NOT EXISTS we_swaps (
    id VARCHAR(64) PRIMARY KEY,
    game_code VARCHAR(32) NOT NULL REFERENCES we_games(code) ON DELETE CASCADE,
    round INT NOT NULL DEFAULT 1,
    initiator_name VARCHAR(64) NOT NULL,
    target_name VARCHAR(64) NOT NULL,
    initiator_box INT NOT NULL,
    target_box INT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Enable Row Level Security (RLS) and Allow Anon Access
ALTER TABLE we_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE we_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE we_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE we_swaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read-write for we_games" ON we_games FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read-write for we_questions" ON we_questions FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read-write for we_players" ON we_players FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read-write for we_swaps" ON we_swaps FOR ALL USING (true) WITH CHECK (true);

-- 6. Enable Realtime Publications
ALTER PUBLICATION supabase_realtime ADD TABLE we_games;
ALTER PUBLICATION supabase_realtime ADD TABLE we_players;
ALTER PUBLICATION supabase_realtime ADD TABLE we_swaps;

-- 7. Grant Table Permissions to anon and authenticated roles
GRANT ALL ON TABLE we_games TO anon, authenticated;
GRANT ALL ON TABLE we_questions TO anon, authenticated;
GRANT ALL ON TABLE we_players TO anon, authenticated;
GRANT ALL ON TABLE we_swaps TO anon, authenticated;

