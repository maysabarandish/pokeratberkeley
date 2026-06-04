-- CreateTable
CREATE TABLE "table_seats" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "table_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "stack" INTEGER NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "table_seats_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "table_seats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "table_seats_table_id_user_id_key" ON "table_seats"("table_id", "user_id");
