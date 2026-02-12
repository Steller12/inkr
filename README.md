# Inkr

Real-time collaborative whiteboard with a React frontend and an Express + Socket.IO backend backed by MongoDB.

## Project Layout

- `frontend`: React app (`create-react-app`)
- `backend`: Express API + Socket.IO server + MongoDB persistence

## Run Locally

1. Configure backend environment:

```bash
cd backend
copy .env.example .env
```

2. Start backend:

```bash
npm install
npm run dev
```

3. Configure frontend environment:

```bash
cd ../frontend
copy .env.example .env
```

4. Start frontend in a second terminal:

```bash
npm install
npm start
```

Frontend: `http://localhost:3000`  
Backend: `http://localhost:4000`

## Board Collaboration

- Click `Share board` to create a board with a random unique ID.
- Share button copies a board link such as `http://localhost:3000?boardId=8f6f6cb8-...`.
- Opening a shared link joins that board automatically.
- Strokes and clear actions are synced live across clients in the same board.
- The board snapshot is persisted in MongoDB and reloaded when users rejoin.

## Troubleshooting

- If backend fails with `EADDRINUSE` on port `4000`, stop the process using that port or change `PORT` in `backend/.env`.
