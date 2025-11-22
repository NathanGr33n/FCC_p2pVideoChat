// DOM Elements
const roomModal = document.getElementById('room-modal');
const errorModal = document.getElementById('error-modal');
const roomInput = document.getElementById('room-input');
const joinBtn = document.getElementById('join-btn');
const roomError = document.getElementById('room-error');
const errorMessage = document.getElementById('error-message');
const errorOkBtn = document.getElementById('error-ok-btn');
const videoContainer = document.getElementById('video-container');
const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');
const currentRoomSpan = document.getElementById('current-room');
const statusText = document.getElementById('status');
const remoteLabel = document.getElementById('remote-label');

// State
let socket;
let localStream;
let peerConnection;
let currentRoom;
let remoteUserId;

// WebRTC Configuration
const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

// Initialize
async function init() {
  try {
    // Request media access first
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });

    // Display local stream
    localVideo.srcObject = localStream;

    // Initialize Socket.IO
    socket = io();
    setupSocketListeners();

    // Show room modal after successful media access
    showRoomModal();
  } catch (error) {
    console.error('Media access error:', error);
    showError('Camera and microphone access are required for this application. Please grant permissions and refresh the page.');
  }
}

// Show room input modal
function showRoomModal() {
  roomModal.classList.remove('hidden');
  roomInput.focus();
}

// Show error modal
function showError(message) {
  errorMessage.textContent = message;
  errorModal.classList.remove('hidden');
}

// Event Listeners
joinBtn.addEventListener('click', joinRoom);
roomInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    joinRoom();
  }
});

errorOkBtn.addEventListener('click', () => {
  errorModal.classList.add('hidden');
  // If no room joined yet, show room modal again
  if (!currentRoom) {
    showRoomModal();
  }
});

// Join Room
function joinRoom() {
  const roomName = roomInput.value.trim();

  // Validate room name
  if (!roomName) {
    roomError.textContent = 'Please enter a valid room name';
    roomError.classList.remove('hidden');
    return;
  }

  roomError.classList.add('hidden');
  socket.emit('join-room', roomName);
}

// Setup Socket Listeners
function setupSocketListeners() {
  socket.on('room-joined', (roomName) => {
    currentRoom = roomName;
    currentRoomSpan.textContent = roomName;
    roomModal.classList.add('hidden');
    videoContainer.classList.remove('hidden');
    statusText.textContent = 'Waiting for another person to join...';
  });

  socket.on('invalid-room-name', () => {
    roomError.textContent = 'Please enter a valid room name';
    roomError.classList.remove('hidden');
  });

  socket.on('room-full', () => {
    showError('This room is full. Please try another room.');
  });

  socket.on('other-user', (userId) => {
    remoteUserId = userId;
    statusText.textContent = 'Connected! Starting video chat...';
    remoteLabel.textContent = 'Peer';
    // Create offer as the second person joining
    createOffer(userId);
  });

  socket.on('user-joined', (userId) => {
    remoteUserId = userId;
    statusText.textContent = 'Connected! Starting video chat...';
    remoteLabel.textContent = 'Peer';
    // Wait for offer from the joining user
  });

  socket.on('offer', async (data) => {
    remoteUserId = data.sender;
    await createAnswer(data);
  });

  socket.on('answer', async (data) => {
    if (peerConnection) {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    }
  });

  socket.on('ice-candidate', async (data) => {
    if (peerConnection && data.candidate) {
      try {
        await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (error) {
        console.error('Error adding ICE candidate:', error);
      }
    }
  });

  socket.on('user-disconnected', () => {
    statusText.textContent = 'Peer disconnected. Waiting for reconnection...';
    remoteLabel.textContent = 'Waiting for peer...';
    if (remoteVideo.srcObject) {
      remoteVideo.srcObject.getTracks().forEach(track => track.stop());
      remoteVideo.srcObject = null;
    }
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    remoteUserId = null;
  });
}

// Create Peer Connection
function createPeerConnection(userId) {
  peerConnection = new RTCPeerConnection(configuration);

  // Add local stream tracks
  localStream.getTracks().forEach(track => {
    peerConnection.addTrack(track, localStream);
  });

  // Handle incoming tracks
  peerConnection.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
    statusText.textContent = 'Connected and chatting!';
  };

  // Handle ICE candidates
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('ice-candidate', {
        target: userId,
        candidate: event.candidate
      });
    }
  };

  // Handle connection state changes
  peerConnection.onconnectionstatechange = () => {
    console.log('Connection state:', peerConnection.connectionState);
    if (peerConnection.connectionState === 'disconnected' || 
        peerConnection.connectionState === 'failed') {
      statusText.textContent = 'Connection lost. Peer may reconnect...';
    }
  };

  return peerConnection;
}

// Create Offer
async function createOffer(userId) {
  createPeerConnection(userId);

  try {
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    socket.emit('offer', {
      target: userId,
      sdp: peerConnection.localDescription
    });
  } catch (error) {
    console.error('Error creating offer:', error);
  }
}

// Create Answer
async function createAnswer(data) {
  createPeerConnection(data.sender);

  try {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    socket.emit('answer', {
      target: data.sender,
      sdp: peerConnection.localDescription
    });
  } catch (error) {
    console.error('Error creating answer:', error);
  }
}

// Start the application
init();
