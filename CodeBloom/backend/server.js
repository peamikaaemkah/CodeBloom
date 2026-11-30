const express = require("express");
const cors = require("cors");
require("dotenv").config();

const authRoutes = require("./src/routes/auth.routes");
const learnerRoutes = require("./src/routes/learner.routes");
const quizRoutes = require("./src/routes/quiz.routes");
const adminRoutes = require("./src/routes/admin.routes");

const app = express();
const PORT = process.env.PORT || 9999;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:4200",
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "OK", service: "CodeBloom Adaptive Learning API" });
});

// Modular REST API Routes
app.use("/api/auth", authRoutes);
app.use("/api/learner", learnerRoutes);
app.use("/api/quiz", quizRoutes);
app.use("/api/admin", adminRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled Server Error:", err);
  res.status(500).json({ success: false, error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`CodeBloom Server running on port ${PORT}`);
});
