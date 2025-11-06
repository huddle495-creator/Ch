// server.js
// Simple pairing relay server for Royale-Like demo
// Usage:
//   npm init -y
//   npm install express ws
//   node server.js
//
// - Pairs two clients into a room. Relays messages between partners.
// - Supports "join", "action" messages. Also supports a "watch" mode.
// - Minimal validation: ensure messages are JSON and small.

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static('.')); // serve client files if you like

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let waiting = null; // waiting socket
const rooms = new Map(); // roomId -> [wsA, wsB]

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { console.warn('send err', e); }
  }
}

wss.on('connection', (ws) => {
  ws.id = Math.random().toString(36).slice(2,9);
  ws.room = null;
  console.log('conn', ws.id);

  ws.on('message', (msg) => {
    let data;
    try { data = JSON.parse(msg); } catch(e){ return; }
    // Handle join request
    if(data.type === 'join'){
      // optionally spectator mode
      if(data.mode === 'watch'){
        // do simple echo back
        send(ws, {type:'joined', clientId:ws.id, role:'watch'});
        return;
      }
      if(waiting && waiting.readyState === WebSocket.OPEN && waiting !== ws){
        // pair them
        const roomId = Math.random().toString(36).slice(2,9);
        rooms.set(roomId, [waiting, ws]);
        waiting.room = roomId; ws.room = roomId;
        send(waiting, { type:'joined', clientId: waiting.id, role: 'player', room: roomId, partnerId: ws.id, you:'A' });
        send(ws, { type:'joined', clientId: ws.id, role: 'player', room: roomId, partnerId: waiting.id, you:'B' });
        console.log('paired', waiting.id, ws.id, 'room', roomId);
        waiting = null;
      } else {
        // no waiting -> put in waiting
        waiting = ws;
        send(ws, { type:'waiting', clientId: ws.id });
        console.log('waiting', ws.id);
      }
      return;
    }

    // relay to partner if in a room
    if(ws.room){
      const peers = rooms.get(ws.room) || [];
      for(const peer of peers){
        if(peer !== ws && peer.readyState === WebSocket.OPEN){
          // forward message (no change)
          try { peer.send(msg); } catch(e){ console.warn('relay err', e); }
        }
      }
    } else {
      // not in a room: certain messages can be processed here
      // if single-player online mode requested, optionally send back ack
      if(data.type === 'wantAI'){
        // reply with minimal ack
        send(ws, { type:'aiReady' });
      }
    }
  });

  ws.on('close', () => {
    console.log('close', ws.id, 'room', ws.room);
    // if was waiting, clear
    if(waiting === ws) waiting = null;
    if(ws.room){
      const peers = rooms.get(ws.room) || [];
      for(const peer of peers){
        if(peer !== ws && peer.readyState === WebSocket.OPEN){
          send(peer, { type:'partnerLeft' });
          peer.room = null;
        }
      }
      rooms.delete(ws.room);
      ws.room = null;
    }
  });

  // initial greeting
  send(ws, { type:'hello', serverTime: Date.now() });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
