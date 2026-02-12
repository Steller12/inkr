const http = require("http");
const { randomUUID } = require("crypto");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const dotenv = require("dotenv");
const Board = require("./models/Board");

dotenv.config();

const PORT = Number(process.env.PORT || 4000);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: FRONTEND_ORIGIN,
    methods: ["GET", "POST", "PUT", "DELETE"],
  },
});

app.use(
  cors({
    origin: FRONTEND_ORIGIN,
  })
);
app.use(express.json({ limit: "10mb" }));

function normalizeBoardId(input) {
  if (typeof input !== "string") {
    return null;
  }

  const boardId = input.trim();
  if (!boardId) {
    return null;
  }

  // Keep board IDs URL-safe and short enough for copy/share.
  const valid = /^[a-zA-Z0-9_-]{1,64}$/.test(boardId);
  return valid ? boardId : null;
}

function toBoardPayload(boardDoc) {
  return {
    boardId: boardDoc.boardId,
    snapshotDataUrl: boardDoc.snapshotDataUrl,
    createdAt: boardDoc.createdAt,
    updatedAt: boardDoc.updatedAt,
  };
}

async function ensureBoard(boardId) {
  return Board.findOneAndUpdate(
    { boardId },
    { $setOnInsert: { boardId } },
    { upsert: true, new: true, runValidators: true }
  );
}

async function ensureBoardWithCreatedFlag(boardId) {
  const existingBoard = await Board.findOne({ boardId });
  if (existingBoard) {
    return { board: existingBoard, created: false };
  }

  try {
    const createdBoard = await Board.create({ boardId });
    return { board: createdBoard, created: true };
  } catch (error) {
    if (error?.code === 11000) {
      const board = await Board.findOne({ boardId });
      return { board, created: false };
    }

    throw error;
  }
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/boards", async (req, res) => {
  try {
    let boardId = null;

    if (req.body?.boardId === undefined || req.body?.boardId === null) {
      boardId = randomUUID();
    } else {
      boardId = normalizeBoardId(req.body.boardId);
      if (!boardId) {
        return res.status(400).json({ error: "Invalid boardId." });
      }
    }

    const result = await ensureBoardWithCreatedFlag(boardId);
    const board = result.board;

    res.status(result.created ? 201 : 200).json({
      ...toBoardPayload(board),
      created: result.created,
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to create board." });
  }
});

app.get("/api/boards/:boardId", async (req, res) => {
  try {
    const boardId = normalizeBoardId(req.params.boardId);
    if (!boardId) {
      return res.status(400).json({ error: "Invalid boardId." });
    }

    const board = await ensureBoard(boardId);
    return res.json(toBoardPayload(board));
  } catch (error) {
    return res.status(500).json({ error: "Failed to load board." });
  }
});

app.put("/api/boards/:boardId/snapshot", async (req, res) => {
  try {
    const boardId = normalizeBoardId(req.params.boardId);
    const snapshotDataUrl = req.body?.snapshotDataUrl;

    if (!boardId) {
      return res.status(400).json({ error: "Invalid boardId." });
    }

    if (
      typeof snapshotDataUrl !== "string" ||
      !snapshotDataUrl.startsWith("data:image/")
    ) {
      return res.status(400).json({ error: "Invalid snapshotDataUrl." });
    }

    const board = await Board.findOneAndUpdate(
      { boardId },
      { $set: { snapshotDataUrl } },
      { upsert: true, new: true, runValidators: true }
    );

    return res.json({
      boardId: board.boardId,
      updatedAt: board.updatedAt,
    });
  } catch (error) {
    return res.status(500).json({ error: "Failed to save snapshot." });
  }
});

app.delete("/api/boards/:boardId/clear", async (req, res) => {
  try {
    const boardId = normalizeBoardId(req.params.boardId);
    if (!boardId) {
      return res.status(400).json({ error: "Invalid boardId." });
    }

    await Board.findOneAndUpdate(
      { boardId },
      { $set: { snapshotDataUrl: null } },
      { upsert: true, runValidators: true }
    );
    io.to(boardId).emit("clear-board", { boardId });

    return res.status(204).send();
  } catch (error) {
    return res.status(500).json({ error: "Failed to clear board." });
  }
});

io.on("connection", (socket) => {
  socket.on("join-board", async (payload) => {
    const boardId = normalizeBoardId(payload?.boardId);
    if (!boardId) {
      socket.emit("server-error", { message: "Invalid boardId." });
      return;
    }

    socket.join(boardId);
    await ensureBoard(boardId);
    socket.emit("joined-board", { boardId });
  });

  socket.on("stroke", (payload) => {
    const boardId = normalizeBoardId(payload?.boardId);
    if (!boardId) {
      return;
    }

    const from = payload?.from;
    const to = payload?.to;
    const style = payload?.style;
    if (!from || !to || !style) {
      return;
    }

    socket.to(boardId).emit("stroke", {
      boardId,
      from,
      to,
      style,
    });
  });

  socket.on("clear-board", async (payload) => {
    const boardId = normalizeBoardId(payload?.boardId);
    if (!boardId) {
      return;
    }

    await Board.findOneAndUpdate(
      { boardId },
      { $set: { snapshotDataUrl: null } },
      { upsert: true, runValidators: true }
    );
    socket.to(boardId).emit("clear-board", { boardId });
  });
});

async function connectDatabase() {
  if (!MONGODB_URI) {
    throw new Error("Missing MONGODB_URI in environment.");
  }

  await mongoose.connect(MONGODB_URI);
  // eslint-disable-next-line no-console
  console.log("Connected to MongoDB");
}

async function start() {
  try {
    await connectDatabase();
    server.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Backend listening on http://localhost:${PORT}`);
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("Backend startup failed:", error);
    process.exit(1);
  }
}

start();
