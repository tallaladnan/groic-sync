# Groic Sync — BitForge Labs

A tiny web app for **listening to music together in sync**. Create a room, share the room
ID with friends, and whatever plays for you plays for them too.

## Problem
Listening "together" over a call means everyone presses play at a slightly different
moment. Groic Sync keeps a shared room state (song, playing/paused, position) in sync so
remote friends hear the same track at the same time.

## Features
- **Join/create a room** by typing any room ID (no accounts).
- **Search YouTube** from inside the app (`/api/search`) and pick a track.
- **Shared playback state** broadcast over Socket.IO: changing the song, play/pause, and
  position are pushed to everyone in the room.
- **Custom player UI** over a hidden YouTube IFrame embed, with thumbnail, title, channel
  and progress bar.

## Stack
- **Backend:** Python, Flask, Flask-SocketIO.
- **Search:** `youtubesearchpython`.
- **Frontend:** plain HTML/CSS/JS, Socket.IO client, YouTube IFrame API (no build step).

## Run steps
```bash
pip install -r requirements.txt
export SECRET_KEY=dev-secret        # required — the app won't start without it
python app.py                       # then open http://localhost:3000
```
Or `cp .env.example .env`, set `SECRET_KEY`, and source it. Open the URL in two browsers,
join the same Room ID, and pick a song.

## Honest limitations
- **Room state is in-memory.** It resets when the server restarts and is per-process, so
  it won't work across multiple workers/instances.
- **No authentication.** Anyone who knows (or guesses) a room ID can join and control it.
- **Development server only** (`debug=True`, `allow_unsafe_werkzeug=True`); not hardened
  for production or public exposure.
- **Sync is approximate.** It broadcasts state changes, with no continuous clock
  correction — listeners can drift by a fraction of a second.
- **Depends on YouTube** and an unofficial search library; both can change or break, and
  playback rights/region restrictions apply.
- **No tests.**

## Roadmap
- Persistent rooms (Redis/DB) and scale beyond a single process.
- Lightweight auth / room ownership.
- Periodic drift correction based on a shared clock.
- A proper production WSGI/ASGI launch config.

## License
MIT © BitForge Labs. See [LICENSE](LICENSE).
