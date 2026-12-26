# Developer Notes — Groic Sync (BitForge Labs)

Single-file Flask + Socket.IO backend (`app.py`) plus a static frontend in `public/`.

## Backend (`app.py`)
- `SECRET_KEY` is read from the environment and the app **raises at startup** if it is
  missing — set it before running (`export SECRET_KEY=...` or a local `.env`).
- Room state lives in the module-level `rooms` dict:
  `{room: {"videoId", "state", "time", "updatedAt"}}`. **In-memory only.**
- Socket.IO events:
  - `join_room` → replays current `room_state` to the joining client.
  - `play_song` → broadcasts `song_changed` to the room.
  - `player_state_change` → broadcasts `sync_state` (state + time) to others.
- HTTP: `GET /api/search?q=` proxies a YouTube search via `youtubesearchpython`.

## Frontend (`public/`)
- `index.html` + `app.js` + `style.css`. Uses the Socket.IO client and the YouTube
  IFrame API; the player itself is a nearly invisible YouTube embed, with a custom UI.
- `app.js` guards against feedback loops with an `ignorePlayerEvents` flag.

## Running
```
pip install -r requirements.txt
export SECRET_KEY=dev-secret
python app.py            # → http://localhost:3000
```
The dev server runs with `debug=True` and `allow_unsafe_werkzeug=True` — development only.

## Known gaps
- No persistence, no auth, no tests; room state is per-process (won't survive restarts or
  multiple workers). Sync is approximate (room state, not per-frame).
