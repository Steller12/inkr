# Inkr Backend

Express + Socket.IO backend for the whiteboard frontend with MongoDB persistence.

## Run

```bash
copy .env.example .env
npm install
npm run dev
```

Server default: `http://localhost:4000`

## Environment

Copy `.env.example` to `.env` if needed.

- `PORT`: backend port (default `4000`)
- `FRONTEND_ORIGIN`: allowed browser origin for CORS (default `http://localhost:3000`)
- `MONGODB_URI`: MongoDB connection string (example: `mongodb://localhost:27017/inkr`)

## MongoDB Notes

- Local MongoDB: `mongodb://localhost:27017/inkr`
- MongoDB Atlas: `mongodb+srv://<user>:<password>@<cluster>/<db>?retryWrites=true&w=majority`
- If connection fails, verify MongoDB is running and credentials/network access are correct.

## API

- `GET /health`
- `POST /api/boards` (body optional; if omitted, server generates a random board ID)
- `GET /api/boards/:boardId`
- `PUT /api/boards/:boardId/snapshot` with `{ "snapshotDataUrl": "data:image/png;base64,..." }`
- `DELETE /api/boards/:boardId/clear`

## Socket Events

- Client -> Server: `join-board`, `stroke`, `clear-board`
- Server -> Client: `joined-board`, `stroke`, `clear-board`, `server-error`
