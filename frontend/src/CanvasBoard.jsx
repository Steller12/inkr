import React, { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { FaPen, FaEraser, FaTrash, FaUser } from "react-icons/fa";

const COLORS = [
  "#fff2cc",
  "#ffe599",
  "#b45f06",
  "#ffffff",
  "#f6b26b",
  "#f9cb9c",
  "#783f04",
  "#d9d9d9",
  "#f4cccc",
  "#ea9999",
  "#cc0000",
  "#999999",
  "#d9ead3",
  "#93c47d",
  "#38761d",
  "#666666",
  "#cfe2f3",
  "#6fa8dc",
  "#0b5394",
  "#000000",
  "#d9d2e9",
  "#8e7cc3",
  "#674ea7",
  "#a64d79",
];

const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || "http://localhost:4000";
const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || API_BASE_URL;

const getInitialBoardId = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get("boardId") || "";
};

const CanvasBoard = () => {
  const gridCanvasRef = useRef(null);
  const drawCanvasRef = useRef(null);
  const socketRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const activeBoardRef = useRef("");
  const saveTimeoutRef = useRef(null);
  const initialBoardIdRef = useRef(getInitialBoardId());

  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#111111");
  const [thickness, setThickness] = useState(4);
  const [boardId, setBoardId] = useState("");
  const [socketState, setSocketState] = useState("connecting");

  const clearDrawingCanvas = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const drawGrid = useCallback((ctx, width, height) => {
    const gap = 75;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#e0e0e0";
    ctx.lineWidth = 0.5;

    for (let x = 0; x <= width; x += gap) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    for (let y = 0; y <= height; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }, []);

  const drawSegment = useCallback((from, to, style) => {
    const canvas = drawCanvasRef.current;
    if (!canvas || !from || !to || !style) {
      return;
    }

    const ctx = canvas.getContext("2d");
    const isEraser = style.tool === "eraser";

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
    ctx.strokeStyle = isEraser ? "rgba(0,0,0,1)" : style.color;
    ctx.lineWidth = isEraser ? Math.max(style.thickness * 4, 12) : style.thickness;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }, []);

  const loadBoardSnapshot = useCallback(
    async (targetBoardId) => {
      const canvas = drawCanvasRef.current;
      if (!canvas || !targetBoardId) {
        return;
      }

      const response = await fetch(
        `${API_BASE_URL}/api/boards/${encodeURIComponent(targetBoardId)}`
      );

      if (!response.ok) {
        throw new Error("Failed to load board.");
      }

      const data = await response.json();
      clearDrawingCanvas();

      if (!data.snapshotDataUrl) {
        return;
      }

      const ctx = canvas.getContext("2d");
      const image = new Image();
      image.onload = () => {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      };
      image.src = data.snapshotDataUrl;
    },
    [clearDrawingCanvas]
  );

  const saveSnapshot = useCallback(async (forcedBoardId) => {
    const targetBoardId = forcedBoardId || activeBoardRef.current;
    const canvas = drawCanvasRef.current;
    if (!targetBoardId || !canvas) {
      return;
    }

    const snapshotDataUrl = canvas.toDataURL("image/png");
    await fetch(
      `${API_BASE_URL}/api/boards/${encodeURIComponent(targetBoardId)}/snapshot`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ snapshotDataUrl }),
      }
    );
  }, []);

  const queueSnapshotSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      saveSnapshot().catch(() => {});
    }, 600);
  }, [saveSnapshot]);

  const activateBoard = useCallback(
    async (nextBoardId) => {
      const normalized = (nextBoardId || "").trim();
      if (!normalized) {
        return;
      }

      activeBoardRef.current = normalized;
      setBoardId(normalized);

      const params = new URLSearchParams(window.location.search);
      params.set("boardId", normalized);
      window.history.replaceState({}, "", `?${params.toString()}`);

      if (socketRef.current) {
        socketRef.current.emit("join-board", { boardId: normalized });
      }

      await loadBoardSnapshot(normalized);
    },
    [loadBoardSnapshot]
  );

  const handleClearBoard = useCallback(async () => {
    const targetBoardId = activeBoardRef.current;
    clearDrawingCanvas();

    if (!targetBoardId) {
      return;
    }

    await fetch(
      `${API_BASE_URL}/api/boards/${encodeURIComponent(targetBoardId)}/clear`,
      {
        method: "DELETE",
      }
    );
  }, [clearDrawingCanvas]);

  const handleShareBoard = useCallback(async () => {
    let targetBoardId = activeBoardRef.current;

    if (!targetBoardId) {
      const createResponse = await fetch(`${API_BASE_URL}/api/boards`, {
        method: "POST",
      });

      if (!createResponse.ok) {
        throw new Error("Failed to create board.");
      }

      const board = await createResponse.json();
      targetBoardId = board.boardId;
      if (!targetBoardId) {
        throw new Error("Backend returned no boardId.");
      }

      activeBoardRef.current = targetBoardId;
      setBoardId(targetBoardId);

      const params = new URLSearchParams(window.location.search);
      params.set("boardId", targetBoardId);
      window.history.replaceState({}, "", `?${params.toString()}`);

      if (socketRef.current) {
        socketRef.current.emit("join-board", { boardId: targetBoardId });
      }

      await saveSnapshot(targetBoardId);
    }

    const shareUrl = `${window.location.origin}?boardId=${encodeURIComponent(
      targetBoardId
    )}`;

    try {
      await navigator.clipboard.writeText(shareUrl);
      window.alert("Share link copied to clipboard.");
    } catch (_error) {
      window.prompt("Copy this board link:", shareUrl);
    }
  }, [saveSnapshot]);

  useEffect(() => {
    const gridCanvas = gridCanvasRef.current;
    const drawCanvas = drawCanvasRef.current;
    if (!gridCanvas || !drawCanvas) {
      return undefined;
    }

    const gridCtx = gridCanvas.getContext("2d");

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      gridCanvas.width = drawCanvas.width = width;
      gridCanvas.height = drawCanvas.height = height;
      drawGrid(gridCtx, width, height);

      if (activeBoardRef.current) {
        loadBoardSnapshot(activeBoardRef.current).catch(() => {});
      }
    };

    resize();
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
    };
  }, [drawGrid, loadBoardSnapshot]);

  useEffect(() => {
    const drawCanvas = drawCanvasRef.current;
    if (!drawCanvas) {
      return undefined;
    }

    const getPos = (event) => {
      const rect = drawCanvas.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };

    const startDrawing = (event) => {
      isDrawingRef.current = true;
      lastPointRef.current = getPos(event);
    };

    const draw = (event) => {
      if (!isDrawingRef.current || !lastPointRef.current) {
        return;
      }

      const to = getPos(event);
      const from = lastPointRef.current;
      const style = { tool, color, thickness };

      drawSegment(from, to, style);
      lastPointRef.current = to;

      if (activeBoardRef.current && socketRef.current) {
        socketRef.current.emit("stroke", {
          boardId: activeBoardRef.current,
          from,
          to,
          style,
        });
      }
    };

    const stopDrawing = () => {
      if (!isDrawingRef.current) {
        return;
      }

      isDrawingRef.current = false;
      lastPointRef.current = null;
      queueSnapshotSave();
    };

    drawCanvas.addEventListener("mousedown", startDrawing);
    drawCanvas.addEventListener("mousemove", draw);
    drawCanvas.addEventListener("mouseup", stopDrawing);
    drawCanvas.addEventListener("mouseleave", stopDrawing);

    return () => {
      drawCanvas.removeEventListener("mousedown", startDrawing);
      drawCanvas.removeEventListener("mousemove", draw);
      drawCanvas.removeEventListener("mouseup", stopDrawing);
      drawCanvas.removeEventListener("mouseleave", stopDrawing);
    };
  }, [tool, color, thickness, drawSegment, queueSnapshotSave]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setSocketState("connected");
      if (activeBoardRef.current) {
        socket.emit("join-board", { boardId: activeBoardRef.current });
      }
    });

    socket.on("disconnect", () => {
      setSocketState("disconnected");
    });

    socket.on("stroke", (payload) => {
      if (!payload || payload.boardId !== activeBoardRef.current) {
        return;
      }

      drawSegment(payload.from, payload.to, payload.style);
    });

    socket.on("clear-board", (payload) => {
      if (!payload || payload.boardId !== activeBoardRef.current) {
        return;
      }

      clearDrawingCanvas();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [drawSegment, clearDrawingCanvas]);

  useEffect(() => {
    if (initialBoardIdRef.current) {
      activateBoard(initialBoardIdRef.current).catch(() => {});
    }

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [activateBoard]);

  return (
    <>
      <canvas
        ref={gridCanvasRef}
        style={{ position: "absolute", top: 0, left: 0, zIndex: 0 }}
      />
      <canvas
        ref={drawCanvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          zIndex: 1,
          cursor: tool === "eraser" ? "cell" : "crosshair",
        }}
      />

      <div
        style={{
          position: "fixed",
          top: 16,
          left: 16,
          background: "#ffffffdd",
          borderRadius: 12,
          padding: "8px 14px",
          fontWeight: "bold",
          boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          zIndex: 100,
        }}
      >
        Inkr Whiteboard
      </div>

      <div
        style={{
          position: "fixed",
          top: 16,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: "#ffffffdd",
          borderRadius: 12,
          padding: "8px 10px",
          boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
        }}
      >
        <button
          onClick={() => handleClearBoard().catch(() => {})}
          style={{
            background: "#fff",
            border: "1px solid #ccc",
            padding: "6px 12px",
            borderRadius: 10,
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <FaTrash /> Clear
        </button>
      </div>

      <div
        style={{
          position: "fixed",
          top: 16,
          right: 16,
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: "#ffffffdd",
          padding: "6px 10px",
          borderRadius: 12,
          boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
          zIndex: 100,
        }}
      >
        <FaUser size={20} />
        <span style={{ fontSize: 12, color: "#555" }}>{socketState}</span>
        <button
          onClick={handleShareBoard}
          style={{
            background: "#4a6cf7",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "6px 12px",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          Share board
        </button>
      </div>

      <div
        style={{
          position: "fixed",
          bottom: 16,
          left: 16,
          zIndex: 100,
          background: "#ffffffdd",
          border: "1px solid #ddd",
          borderRadius: 10,
          padding: "6px 10px",
          fontSize: 12,
        }}
      >
        Room: {boardId || "-"}
      </div>

      <div
        style={{
          position: "fixed",
          top: "50%",
          left: 16,
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          zIndex: 10,
        }}
      >
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setTool("pen")}
            style={{
              background: tool === "pen" ? "#d0ebff" : "#fff",
              padding: 10,
              borderRadius: 12,
              border: "1px solid #ccc",
            }}
          >
            <FaPen size={20} />
          </button>
          <div
            style={{
              position: "absolute",
              left: 50,
              top: "50%",
              transform:
                tool === "pen"
                  ? "translateY(-50%) scale(1)"
                  : "translateY(-50%) scale(0.95)",
              opacity: tool === "pen" ? 1 : 0,
              pointerEvents: tool === "pen" ? "auto" : "none",
              transition: "all 0.3s ease",
              background: "#fff",
              border: "1px solid #ccc",
              borderRadius: 10,
              padding: 8,
              boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              width: 130,
            }}
          >
            <input
              type="range"
              min={1}
              max={20}
              value={thickness}
              onChange={(event) => setThickness(Number(event.target.value))}
              style={{ width: "100%" }}
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4,1fr)",
                gap: 4,
              }}
            >
              {COLORS.map((paletteColor) => (
                <div
                  key={paletteColor}
                  onClick={() => setColor(paletteColor)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: paletteColor,
                    border:
                      color === paletteColor
                        ? "2px solid #000"
                        : "1px solid #ccc",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <button
          onClick={() => setTool("eraser")}
          style={{
            background: tool === "eraser" ? "#ffd6d6" : "#fff",
            padding: 10,
            borderRadius: 12,
            border: "1px solid #ccc",
          }}
        >
          <FaEraser size={20} />
        </button>
      </div>
    </>
  );
};

export default CanvasBoard;
