-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "berkeley_email" TEXT NOT NULL,
    "sid" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "account_type" TEXT NOT NULL DEFAULT 'enrolled_student',
    "staff_title" TEXT,
    "chip_balance" INTEGER NOT NULL DEFAULT 10000,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "roster_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "berkeley_email" TEXT NOT NULL,
    "sid" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "section" TEXT,
    "enrollment_status" TEXT NOT NULL DEFAULT 'enrolled',
    "claimed_user_id" TEXT,
    "claimed_at" DATETIME,
    "uploaded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roster_entries_claimed_user_id_fkey" FOREIGN KEY ("claimed_user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "account_claims" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email_used" TEXT NOT NULL,
    "sid_used" TEXT NOT NULL,
    "matched_roster_entry_id" TEXT,
    "status" TEXT NOT NULL,
    "attempted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "playing_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "label" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "window_start" DATETIME NOT NULL,
    "window_end" DATETIME NOT NULL,
    "week_number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "created_by_staff_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "weekly_requirements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "week_number" INTEGER NOT NULL,
    "required_minutes" INTEGER NOT NULL DEFAULT 120,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT
);

-- CreateTable
CREATE TABLE "tables" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "max_seats" INTEGER NOT NULL DEFAULT 6,
    "small_blind" INTEGER NOT NULL DEFAULT 1,
    "big_blind" INTEGER NOT NULL DEFAULT 2,
    "buyin_chips" INTEGER NOT NULL DEFAULT 200,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" DATETIME,
    CONSTRAINT "tables_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "playing_sessions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "hands" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "table_id" TEXT NOT NULL,
    "hand_number" INTEGER NOT NULL,
    "week_number" INTEGER NOT NULL,
    "board" TEXT NOT NULL,
    "pot_total" INTEGER NOT NULL DEFAULT 0,
    "started_at" DATETIME NOT NULL,
    "ended_at" DATETIME,
    "rng_seed_hash" TEXT NOT NULL,
    CONSTRAINT "hands_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "hand_players" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hand_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "hole_cards" TEXT NOT NULL,
    "starting_stack" INTEGER NOT NULL,
    "ending_stack" INTEGER NOT NULL DEFAULT 0,
    "amount_won" INTEGER NOT NULL DEFAULT 0,
    "showed_cards" BOOLEAN NOT NULL DEFAULT false,
    "final_hand_strength" TEXT,
    "result" TEXT NOT NULL DEFAULT 'folded',
    CONSTRAINT "hand_players_hand_id_fkey" FOREIGN KEY ("hand_id") REFERENCES "hands" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "hand_players_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "hand_actions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hand_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "action_type" TEXT NOT NULL,
    "amount" INTEGER NOT NULL DEFAULT 0,
    "pot_before" INTEGER NOT NULL,
    "pot_after" INTEGER NOT NULL,
    "position" TEXT NOT NULL,
    "timestamp" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hand_actions_hand_id_fkey" FOREIGN KEY ("hand_id") REFERENCES "hands" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "attendance_intervals" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "seated_at" DATETIME NOT NULL,
    "left_at" DATETIME,
    "eligible_minutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    CONSTRAINT "attendance_intervals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "attendance_intervals_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "playing_sessions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "attendance_intervals_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "weekly_student_progress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "week_number" INTEGER NOT NULL,
    "requirement_id" TEXT NOT NULL,
    "eligible_minutes" INTEGER NOT NULL DEFAULT 0,
    "hands_played" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'incomplete',
    "manually_overridden" BOOLEAN NOT NULL DEFAULT false,
    "override_reason" TEXT,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "weekly_student_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "weekly_student_progress_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "weekly_requirements" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "admin_overrides" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "staff_user_id" TEXT NOT NULL,
    "override_type" TEXT NOT NULL,
    "old_value" TEXT NOT NULL,
    "new_value" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "admin_overrides_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "admin_overrides_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "users_berkeley_email_key" ON "users"("berkeley_email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "roster_entries_berkeley_email_key" ON "roster_entries"("berkeley_email");

-- CreateIndex
CREATE UNIQUE INDEX "roster_entries_claimed_user_id_key" ON "roster_entries"("claimed_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_requirements_week_number_key" ON "weekly_requirements"("week_number");

-- CreateIndex
CREATE UNIQUE INDEX "hands_table_id_hand_number_key" ON "hands"("table_id", "hand_number");

-- CreateIndex
CREATE UNIQUE INDEX "hand_players_hand_id_user_id_key" ON "hand_players"("hand_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_student_progress_user_id_week_number_key" ON "weekly_student_progress"("user_id", "week_number");
