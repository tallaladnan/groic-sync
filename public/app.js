const socket = io();

// DOM Elements
const joinView = document.getElementById('join-view');
const playerView = document.getElementById('player-view');
const roomIdInput = document.getElementById('room-id');
const joinBtn = document.getElementById('join-btn');
const leaveBtn = document.getElementById('leave-btn');
const currentRoomSpan = document.getElementById('current-room');

const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const searchResults = document.getElementById('search-results');
const searchLoader = document.getElementById('search-loader');

const currentThumbnail = document.getElementById('current-thumbnail');
const currentTitle = document.getElementById('current-title');
const currentChannel = document.getElementById('current-channel');
const playPauseBtn = document.getElementById('play-pause-btn');

const timeCurrent = document.getElementById('time-current');
const timeTotal = document.getElementById('time-total');
const progressBar = document.getElementById('progress-bar');
const progressFilled = document.getElementById('progress-filled');

// State
let room = null;
let ytPlayer = null;
let isPlaying = false;
let ignorePlayerEvents = false; // Prevent infinite loop when getting commands from server
let currentSongInfo = null;
let progressInterval = null;

// Socket Events
socket.on('room_state', (state) => {
    if (state.videoId) {
        currentSongInfo = { id: state.videoId, title: 'Playing from Sync', channel: 'Unknown' }; // Cannot get full metadata easily without API, would normally send from backend
        // Basic update visually
        loadVideoById(state.videoId, state.time || 0);
        if (state.state === 'playing') {
            ytPlayer.playVideo();
        } else {
            ytPlayer.pauseVideo();
        }
    }
});

socket.on('song_changed', (data) => {
    const { videoId } = data;
    loadVideoById(videoId, 0);
});

socket.on('sync_state', (data) => {
    if (!ytPlayer || !ytPlayer.seekTo) return;

    ignorePlayerEvents = true;

    // Check if seek is needed (more than 2 seconds out of sync)
    const currentLocalTime = ytPlayer.getCurrentTime();
    if (Math.abs(currentLocalTime - data.time) > 2) {
        ytPlayer.seekTo(data.time, true);
    }

    if (data.state === 'playing') {
        ytPlayer.playVideo();
    } else {
        ytPlayer.pauseVideo();
    }

    setTimeout(() => { ignorePlayerEvents = false; }, 500);
});

// UI Event Listeners
joinBtn.addEventListener('click', () => {
    const roomId = roomIdInput.value.trim();
    if (!roomId) return;

    room = roomId;
    socket.emit('join_room', { room });

    joinView.classList.remove('active');
    setTimeout(() => playerView.classList.add('active'), 500);
    currentRoomSpan.innerText = room;
});

leaveBtn.addEventListener('click', () => {
    room = null;
    playerView.classList.remove('active');
    setTimeout(() => joinView.classList.add('active'), 500);
    if (ytPlayer && ytPlayer.stopVideo) ytPlayer.stopVideo();
    clearInterval(progressInterval);
});

searchBtn.addEventListener('click', performSearch);
searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') performSearch();
});

async function performSearch() {
    const query = searchInput.value.trim();
    if (!query) return;

    searchResults.innerHTML = '';
    searchLoader.style.display = 'block';

    try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();

        searchLoader.style.display = 'none';
        searchResults.innerHTML = '';

        data.forEach(song => {
            const div = document.createElement('div');
            div.className = 'song-result';
            div.innerHTML = `
                <img src="${song.thumbnail}" alt="thumb">
                <div class="song-info">
                    <h4>${song.title}</h4>
                    <p>${song.channel} • ${song.duration}</p>
                </div>
            `;
            div.onclick = () => {
                currentSongInfo = song;
                updateUIWithSong(song);

                // Directly load video locally first to satisfy browser autoplay requirement
                if (ytPlayer && ytPlayer.loadVideoById) {
                    ytPlayer.loadVideoById({ videoId: song.id, startSeconds: 0 });
                }

                socket.emit('play_song', { room, videoId: song.id });
            };
            searchResults.appendChild(div);
        });
    } catch (err) {
        console.error(err);
        searchLoader.style.display = 'none';
    }
}

playPauseBtn.addEventListener('click', () => {
    if (!ytPlayer || !ytPlayer.getPlayerState) return;
    const state = ytPlayer.getPlayerState();

    if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.BUFFERING) {
        ytPlayer.pauseVideo();
    } else {
        ytPlayer.unMute(); // Ensure unmuted when explicitly clicked
        ytPlayer.playVideo();
    }
});

progressBar.addEventListener('click', (e) => {
    if (!ytPlayer || !ytPlayer.getDuration) return;
    const rect = progressBar.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    const newTime = ytPlayer.getDuration() * percentage;

    ytPlayer.seekTo(newTime, true);

    // Broadcast seek
    socket.emit('player_state_change', {
        room,
        state: isPlaying ? 'playing' : 'paused',
        time: newTime
    });
});

// YouTube IFRAME API Logic
function onYouTubeIframeAPIReady() {
    ytPlayer = new YT.Player('ytplayer', {
        height: '200',
        width: '300',
        videoId: '',
        playerVars: {
            'playsinline': 1,
            'controls': 0,
            'disablekb': 1,
            'autoplay': 1
        },
        events: {
            'onReady': onPlayerReady,
            'onStateChange': onPlayerStateChange,
            'onError': onPlayerError
        }
    });
}

function onPlayerError(event) {
    console.error("YT Player Error:", event.data);
    // 150 = Video not playble in embedded players
    // 101 = Video not playble in embedded players
    // Try to fallback or notify
}

function onPlayerReady(event) {
    // Player is ready
    updateProgress();
}

function onPlayerStateChange(event) {
    if (ignorePlayerEvents) return;

    const time = ytPlayer.getCurrentTime();

    if (event.data === YT.PlayerState.PLAYING) {
        isPlaying = true;
        playPauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
        document.querySelector('.thumbnail-wrapper').classList.add('playing');

        // Broadcast
        socket.emit('player_state_change', { room, state: 'playing', time });
        progressInterval = setInterval(updateProgress, 1000);

    } else if (event.data === YT.PlayerState.PAUSED) {
        isPlaying = false;
        playPauseBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
        document.querySelector('.thumbnail-wrapper').classList.remove('playing');

        // Broadcast
        socket.emit('player_state_change', { room, state: 'paused', time });
        clearInterval(progressInterval);
    }
}

function loadVideoById(videoId, startTime) {
    if (!ytPlayer || !ytPlayer.loadVideoById) return;

    const currentData = ytPlayer.getVideoData ? ytPlayer.getVideoData() : null;

    // Autoplay bypass strategy: unMute if user interact
    ytPlayer.unMute();

    if (currentData && currentData.video_id === videoId) {
        if (Math.abs(ytPlayer.getCurrentTime() - (startTime || 0)) > 2) {
            ytPlayer.seekTo(startTime || 0, true);
        }
        ytPlayer.playVideo();
    } else {
        ytPlayer.loadVideoById({
            videoId: videoId,
            startSeconds: startTime || 0
        });
        ytPlayer.playVideo();
    }

    if (currentSongInfo && currentSongInfo.id === videoId) {
        // If we selected it, we know the info
        updateUIWithSong(currentSongInfo);
    } else {
        // Fallback or fetched from backend
        // Get generic info via Youtube iframe 
        setTimeout(() => {
            const data = ytPlayer.getVideoData();
            if (data && data.title) {
                currentTitle.innerText = data.title;
                currentChannel.innerText = data.author;
                currentThumbnail.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
            }
        }, 1000);
    }
}

function updateUIWithSong(song) {
    currentTitle.innerText = song.title;
    currentChannel.innerText = song.channel;
    currentThumbnail.src = `https://img.youtube.com/vi/${song.id}/hqdefault.jpg`;
}

function updateProgress() {
    if (!ytPlayer || !ytPlayer.getCurrentTime) return;

    const currentTime = ytPlayer.getCurrentTime();
    const duration = ytPlayer.getDuration();

    if (duration > 0) {
        timeCurrent.innerText = formatTime(currentTime);
        timeTotal.innerText = formatTime(duration);

        const percent = (currentTime / duration) * 100;
        progressFilled.style.width = `${percent}%`;
    }
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}
