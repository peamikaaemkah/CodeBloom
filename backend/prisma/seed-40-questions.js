// Seeds only the course content (lessons, tags, quizzes and the 40 questions) from
// prisma/seed-data/content.json. Idempotent: existing rows are left as they are.
// Accounts are not touched; use `npm run db:seed` for everything.
const { prisma } = require("../src/db");
const { main } = require("./seed");

main({ contentOnly: true })
  .then(() => console.log("content seed finished"))
  .catch((err) => {
    console.error("content seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
