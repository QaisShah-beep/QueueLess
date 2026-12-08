import { Server } from 'socket.io';

let io = null;

export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
  });

  io.on('connection', (socket) => {
    // Join business room (for staff & owners)
    socket.on('join:business', (businessId) => {
      if (businessId) {
        socket.join(`business:${businessId}`);
      }
    });

    // Join branch room (for branch-specific dashboards)
    socket.on('join:branch', (branchId) => {
      if (branchId) {
        socket.join(`branch:${branchId}`);
      }
    });

    socket.on('leave:branch', (branchId) => {
      if (branchId) {
        socket.leave(`branch:${branchId}`);
      }
    });

    // Join individual user room (for staff assignment/permission updates)
    socket.on('join:user', (userId) => {
      if (userId) {
        socket.join(`user:${userId}`);
      }
    });

    // Join queue room (for staff viewing queue & waiting customers)
    socket.on('join:queue', (queueId) => {
      if (queueId) {
        socket.join(`queue:${queueId}`);
      }
    });

    // Join individual token room (for customer live tracking screen)
    socket.on('join:token', (tokenId) => {
      if (tokenId) {
        socket.join(`token:${tokenId}`);
      }
    });

    socket.on('leave:queue', (queueId) => {
      if (queueId) {
        socket.leave(`queue:${queueId}`);
      }
    });

    socket.on('leave:token', (tokenId) => {
      if (tokenId) {
        socket.leave(`token:${tokenId}`);
      }
    });
  });

  return io;
}

export function getIo() {
  return io;
}

export function notifyQueueUpdate(businessId, queueId, payload = {}, branchId = null) {
  if (!io) return;
  if (queueId) {
    io.to(`queue:${queueId}`).emit('queue:updated', { queueId, branchId, ...payload });
  }
  if (branchId) {
    io.to(`branch:${branchId}`).emit('branch:updated', { businessId, branchId, queueId, ...payload });
  }
  if (businessId) {
    io.to(`business:${businessId}`).emit('business:updated', { businessId, branchId, queueId, ...payload });
  }
}

export function notifyTokenStatus(tokenId, queueId, businessId, tokenData, branchId = null) {
  if (!io) return;
  if (tokenId) {
    io.to(`token:${tokenId}`).emit('token:updated', tokenData);
  }
  notifyQueueUpdate(businessId, queueId, { updatedToken: { id: tokenData?.id, status: tokenData?.status } }, branchId);
}

export function notifyCustomerNotification(tokenId, notification) {
  if (!io || !tokenId || !notification) return;
  io.to(`token:${tokenId}`).emit('notification:new', notification);
}

export function notifyStaffUpdate(businessId, userId = null, payload = {}) {
  if (!io) return;
  if (userId) {
    io.to(`user:${userId}`).emit('staff:updated', { businessId, userId, ...payload });
  }
  if (businessId) {
    io.to(`business:${businessId}`).emit('staff:updated', { businessId, userId, ...payload });
    io.to(`business:${businessId}`).emit('business:updated', { businessId, action: 'staff:updated', ...payload });
  }
}

export function notifyBranchUpdate(businessId, branchId = null, payload = {}) {
  if (!io) return;
  if (branchId) {
    io.to(`branch:${branchId}`).emit('branch:updated', { businessId, branchId, ...payload });
  }
  if (businessId) {
    io.to(`business:${businessId}`).emit('branch:updated', { businessId, branchId, ...payload });
    io.to(`business:${businessId}`).emit('business:updated', { businessId, branchId, action: 'branch:updated', ...payload });
  }
}
