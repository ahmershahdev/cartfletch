export function productPresence() {
  const rooms = new Map();
  let size = 0;
  function prune(room, now) {
    for (const [owner, until] of room) {
      if (until <= now) {
        room.delete(owner);
        size--;
      }
    }
  }
  function expire(now = Date.now()) {
    for (const [id, room] of rooms) {
      prune(room, now);
      if (!room.size) rooms.delete(id);
    }
  }
  function visit(id, owner, now = Date.now()) {
    const room = rooms.get(id) || new Map();
    prune(room, now);
    if (!room.has(owner)) {
      if (size >= 10000) return null;
      size++;
    }
    room.set(owner, now + 30000);
    rooms.set(id, room);
    return room.size;
  }
  return { visit, expire };
}
