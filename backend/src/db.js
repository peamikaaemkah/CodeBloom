const { PrismaClient } = require("@prisma/client");
require("dotenv").config();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Add it to backend/.env");
}

// Single shared Prisma client for the whole backend.
const prisma = new PrismaClient();

module.exports = { prisma };
