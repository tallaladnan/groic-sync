from flask import Flask, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit, join_room, leave_room
from youtubesearchpython import VideosSearch
import os

app = Flask(__name__, static_folder='public')
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', '')
if not app.config['SECRET_KEY']:
    raise RuntimeError('Set SECRET_KEY in the environment before starting.')
socketio = SocketIO(app, cors_allowed_origins="*")

rooms = {}

@app.route('/')
def index():
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/<path:path>')
def static_files(path):
    if os.path.exists(os.path.join(app.static_folder, path)):
        return send_from_directory(app.static_folder, path)
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/api/search')
def search():
    query = request.args.get('q')
    if not query:
        return jsonify([])
    try:
        videosSearch = VideosSearch(query, limit=10)
        results = videosSearch.result()['result']
        songs = []
        for r in results:
            if r.get('type') == 'video':
                songs.append({
                    'id': r.get('id'),
                    'title': r.get('title'),
                    'thumbnail': r.get('thumbnails', [{}])[0].get('url', ''),
                    'duration': r.get('duration', ''),
                    'channel': r.get('channel', {}).get('name', '')
                })
        return jsonify(songs)
    except Exception as e:
        print("Search error:", e)
        return jsonify([])

@socketio.on('join_room')
def on_join(data):
    room = data.get('room')
    if not room: return
    join_room(room)
    if room not in rooms:
        # state: 'unstarted', 'playing', 'paused'
        rooms[room] = {'videoId': None, 'state': 'unstarted', 'time': 0, 'updatedAt': 0}
    
    emit('room_state', rooms[room], room=request.sid)

@socketio.on('play_song')
def on_play_song(data):
    room = data.get('room')
    videoId = data.get('videoId')
    if not room or not videoId: return
    
    if room not in rooms:
        rooms[room] = {}
        
    rooms[room]['videoId'] = videoId
    rooms[room]['state'] = 'playing'
    rooms[room]['time'] = 0
    
    # Broadcast to everyone in the room to change song
    emit('song_changed', {'videoId': videoId}, room=room)

@socketio.on('player_state_change')
def on_player_state(data):
    room = data.get('room')
    state = data.get('state') # e.g. 1 for playing, 2 for paused
    time = data.get('time')
    
    if room in rooms:
        rooms[room]['state'] = state
        rooms[room]['time'] = time
        
    # Broadcast sync command to others in room
    emit('sync_state', {'state': state, 'time': time}, room=room, include_self=False)

if __name__ == '__main__':
    print("Starting server on port 3000...")
    socketio.run(app, debug=True, port=3000, allow_unsafe_werkzeug=True)
