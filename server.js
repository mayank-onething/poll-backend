// server.js
import express from "express";
import cors from "cors";
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());

// connect to MongoDB
const client = new MongoClient(process.env.MONGO_URL);
await client.connect();
const db = client.db("polls");
const votes = db.collection("votes");

// create index for pollId once
await votes.createIndex({ pollId: 1 }, { unique: true });

// Helper: safeNumber to coerce counts
const safeNumber = (n) => (typeof n === "number" ? n : 0);

app.get("/poll", async (req, res) => {
  try {
    const { pollId, option } = req.query;

    if (!pollId || !option) {
      return res.status(400).send("Missing pollId or option");
    }

    // sanitize option name: allow only letters,numbers,underscore,hypen
    if (!/^[A-Za-z0-9_\-]+$/.test(option)) {
      return res.status(400).send("Invalid option name");
    }

    // increment counter atomically, create doc if not exists
    await votes.updateOne(
      { pollId },
      {
        $inc: { [option]: 1 },
        $setOnInsert: { createdAt: new Date() },
        $currentDate: { updatedAt: true }
      },
      { upsert: true }
    );

    // redirect user to Webflow results page (attach pollId)
    const redirectTo = `${process.env.REDIRECT_URL}?pollId=${encodeURIComponent(pollId)}`;
    return res.redirect(302, redirectTo);
  } catch (err) {
    console.error("Error /poll:", err);
    return res.status(500).send("Server error");
  }
});

// 2) Results endpoint
// Example: /results?pollId=newsletter-dec
app.get("/results", async (req, res) => {
  try {
    const { pollId } = req.query;
    if (!pollId) {
      return res.status(400).json({ error: "pollId required" });
    }

    const doc = await votes.findOne({ pollId });
    if (!doc) {
      // return empty structure for frontend convenience
      return res.json({
        pollId,
        totalVotes: 0,
        options: {}
      });
    }

    // strip internal fields
    const { _id, pollId: p, createdAt, updatedAt, ...options } = doc;
    // compute total safely
    const totalVotes = Object.values(options).reduce((sum, v) => sum + safeNumber(v), 0);

    return res.json({ pollId, totalVotes, options });
  } catch (err) {
    console.error("Error /results:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// health
app.get("/health", (req, res) => res.send("ok"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Poll server running on ${PORT}`));
