-- CodeBloom: chapter3 schema (16 tables) -> revised schema (18 tables)
-- Generated with `prisma migrate diff`, then edited by hand to backfill existing data.
-- Back up first: pg_dump -U postgres -Fc codebloom_db > before_18_tables.dump

BEGIN;

-- 0) Pre-checks: stop with a clear message instead of guessing about data
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "sub_lesson" WHERE "lesson_id" IS NULL) THEN
    RAISE EXCEPTION 'sub_lesson has rows with lesson_id NULL. Assign them to a lesson or delete them first: SELECT * FROM sub_lesson WHERE lesson_id IS NULL;';
  END IF;
  IF EXISTS (SELECT "tag_id" FROM "lesson_tag" GROUP BY "tag_id" HAVING COUNT(*) > 1) THEN
    RAISE EXCEPTION 'A knowledge_tag is linked to more than one lesson. Keep one lesson per tag first: SELECT tag_id, array_agg(lesson_id) FROM lesson_tag GROUP BY tag_id HAVING COUNT(*) > 1;';
  END IF;
END $$;

-- 1) New enum
CREATE TYPE "result_status_enum" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- 2) user.role_id becomes required: users without a role become STUDENT
INSERT INTO "role" ("role_name") VALUES ('STUDENT') ON CONFLICT ("role_name") DO NOTHING;
UPDATE "user" SET "role_id" = (SELECT "role_id" FROM "role" WHERE "role_name" = 'STUDENT')
WHERE "role_id" IS NULL;

ALTER TABLE "user" DROP CONSTRAINT "user_role_id_fkey";
ALTER TABLE "user" ALTER COLUMN "role_id" SET NOT NULL;
ALTER TABLE "user" ADD CONSTRAINT "user_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("role_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3) lesson.order_index (required, unique): take the number from "บทที่ N" in the name, otherwise by lesson_id
ALTER TABLE "lesson" ADD COLUMN "description" TEXT, ADD COLUMN "order_index" INTEGER;
WITH ordered AS (
  SELECT "lesson_id",
         ROW_NUMBER() OVER (
           ORDER BY NULLIF(substring("lesson_name" FROM 'บทที่\s*([0-9]+)'), '')::int NULLS LAST, "lesson_id"
         ) AS rn
  FROM "lesson"
)
UPDATE "lesson" l SET "order_index" = o.rn FROM ordered o WHERE l."lesson_id" = o."lesson_id";
ALTER TABLE "lesson" ALTER COLUMN "order_index" SET NOT NULL;

-- 4) sub_lesson: order 1..n inside each lesson (avoids clashing on the default 0)
ALTER TABLE "sub_lesson" ADD COLUMN "content_body" TEXT,
  ADD COLUMN "order_index" INTEGER NOT NULL DEFAULT 0,
  ALTER COLUMN "lesson_id" SET NOT NULL;
WITH ordered AS (
  SELECT "sub_lesson_id",
         ROW_NUMBER() OVER (PARTITION BY "lesson_id" ORDER BY "sub_lesson_id") AS rn
  FROM "sub_lesson"
)
UPDATE "sub_lesson" s SET "order_index" = o.rn FROM ordered o WHERE s."sub_lesson_id" = o."sub_lesson_id";

-- 5) quiz
ALTER TABLE "quiz" ADD COLUMN "total_question" INTEGER NOT NULL DEFAULT 10;

-- 6) question: move explanation out of question_data (where import-from-backup.js put it)
ALTER TABLE "question" ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "explanation" TEXT,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "question"
SET "explanation" = NULLIF("question_data"->>'explanation', ''),
    "question_data" = "question_data" - 'explanation'
WHERE "question_data" IS NOT NULL AND jsonb_typeof("question_data") = 'object' AND "question_data" ? 'explanation';

-- 7) submission.result_id (old answers have no round: stay NULL)
ALTER TABLE "submission" ADD COLUMN "result_id" INTEGER;

-- 8) result: existing rows are finished tests, so mark them COMPLETED and start = submit time
ALTER TABLE "result" ADD COLUMN "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "status" "result_status_enum" NOT NULL DEFAULT 'COMPLETED',
  ALTER COLUMN "score" SET DEFAULT 0,
  ALTER COLUMN "test_date" DROP NOT NULL,
  ALTER COLUMN "test_date" DROP DEFAULT;
UPDATE "result" SET "started_at" = "test_date" WHERE "test_date" IS NOT NULL;
ALTER TABLE "result" ALTER COLUMN "status" SET DEFAULT 'IN_PROGRESS';

-- 9) learning_progress
ALTER TABLE "learning_progress" ADD COLUMN "reason" TEXT;

-- 10) New tables
CREATE TABLE "result_question" (
    "result_id" INTEGER NOT NULL,
    "question_id" INTEGER NOT NULL,
    "order_no" INTEGER NOT NULL,
    CONSTRAINT "result_question_pkey" PRIMARY KEY ("result_id","question_id")
);

CREATE TABLE "learning_path" (
    "path_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "starting_lesson_id" INTEGER,
    "recommend_bank" BOOLEAN NOT NULL DEFAULT false,
    "summary_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "learning_path_pkey" PRIMARY KEY ("path_id")
);

-- 11) Indexes
CREATE UNIQUE INDEX "result_question_result_id_order_no_key" ON "result_question"("result_id", "order_no");
CREATE UNIQUE INDEX "learning_path_user_id_key" ON "learning_path"("user_id");
CREATE UNIQUE INDEX "lesson_order_index_key" ON "lesson"("order_index");
CREATE UNIQUE INDEX "lesson_tag_tag_id_key" ON "lesson_tag"("tag_id");
CREATE UNIQUE INDEX "sub_lesson_lesson_id_order_index_key" ON "sub_lesson"("lesson_id", "order_index");
CREATE INDEX "question_tag_id_level_id_idx" ON "question"("tag_id", "level_id");
CREATE INDEX "submission_user_id_idx" ON "submission"("user_id");
CREATE INDEX "submission_result_id_idx" ON "submission"("result_id");
CREATE INDEX "result_user_id_quiz_id_idx" ON "result"("user_id", "quiz_id");

-- 12) Foreign keys
ALTER TABLE "submission" ADD CONSTRAINT "submission_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "result"("result_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "result_question" ADD CONSTRAINT "result_question_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "result"("result_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "result_question" ADD CONSTRAINT "result_question_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("question_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path" ADD CONSTRAINT "learning_path_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path" ADD CONSTRAINT "learning_path_starting_lesson_id_fkey" FOREIGN KEY ("starting_lesson_id") REFERENCES "lesson"("lesson_id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
