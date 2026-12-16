require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./src/routes/auth.routes");
const learnerRoutes = require("./src/routes/learner.routes");
const quizRoutes = require("./src/routes/quiz.routes");
const adminRoutes = require("./src/routes/admin.routes");

const app = express();
const PORT = process.env.PORT || 3000;
const CORS_ORIGINS = (process.env.CORS_ORIGIN || "http://localhost:4200")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({ origin: CORS_ORIGINS, credentials: true }));
app.use(express.json({ limit: "2mb" }));

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "OK", service: "CodeBloom Adaptive Learning API" });
});

app.use("/api/auth", authRoutes);
app.use("/api/learner", learnerRoutes);
app.use("/api/quiz", quizRoutes);
app.use("/api/admin", adminRoutes);

// Unknown API route
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, error: `Not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, error: "Invalid JSON body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ success: false, error: "Request body too large" });
  }
  console.error("Unhandled Server Error:", err);
  res.status(500).json({ success: false, error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`CodeBloom Server running on port ${PORT}`);
});
