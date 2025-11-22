const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Store rooms and their participants
const rooms = new Map();

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join-room', (roomName) => {
    // Validate room name
    if (!roomName || roomName.trim() === '') {
      socket.emit('invalid-room-name');
      return;
    }

    const trimmedRoom = roomName.trim();

    // Check if room exists and has space
    if (!rooms.has(trimmedRoom)) {
      rooms.set(trimmedRoom, new Set());
    }

    const room = rooms.get(trimmedRoom);

    // Check if room is full (max 2 people)
    if (room.size >= 2) {
      socket.emit('room-full');
      return;
    }

    // Add user to room
    room.add(socket.id);
    socket.join(trimmedRoom);
    socket.currentRoom = trimmedRoom;

    console.log(`User ${socket.id} joined room: ${trimmedRoom}. Room size: ${room.size}`);

    // Notify the user they successfully joined
    socket.emit('room-joined', trimmedRoom);

    // If there's another user in the room, notify both users
    if (room.size === 2) {
      const otherUserId = Array.from(room).find(id => id !== socket.id);
      
      // Tell the new user who else is in the room
      socket.emit('other-user', otherUserId);
      
      // Tell the existing user about the new user
      io.to(otherUserId).emit('user-joined', socket.id);
    }
  });

  // WebRTC signaling
  socket.on('offer', (data) => {
    socket.to(data.target).emit('offer', {
      sdp: data.sdp,
      sender: socket.id
    });
  });

  socket.on('answer', (data) => {
    socket.to(data.target).emit('answer', {
      sdp: data.sdp,
      sender: socket.id
    });
  });

  socket.on('ice-candidate', (data) => {
    socket.to(data.target).emit('ice-candidate', {
      candidate: data.candidate,
      sender: socket.id
    });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);

    // Remove user from their room
    if (socket.currentRoom && rooms.has(socket.currentRoom)) {
      const room = rooms.get(socket.currentRoom);
      room.delete(socket.id);

      // Notify the other user if there was one
      if (room.size > 0) {
        const remainingUserId = Array.from(room)[0];
        io.to(remainingUserId).emit('user-disconnected', socket.id);
      }

      // Clean up empty rooms
      if (room.size === 0) {
        rooms.delete(socket.currentRoom);
      }

      console.log(`Room ${socket.currentRoom} now has ${room.size} users`);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
