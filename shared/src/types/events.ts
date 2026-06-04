// Socket.io event name constants

export const CLIENT_EVENTS = {
  JOIN_TABLE: 'table:join',
  LEAVE_TABLE: 'table:leave',
  SIT_DOWN: 'table:sit_down',
  STAND_UP: 'table:stand_up',
  SIT_OUT: 'table:sit_out',
  RETURN_FROM_SIT_OUT: 'table:return',
  PLAYER_ACTION: 'player:action',
  REQUEST_RELOAD: 'player:reload',
} as const;

export const SERVER_EVENTS = {
  TABLE_STATE: 'table:state',
  HAND_STARTED: 'hand:started',
  ACTION_REQUIRED: 'action:required',
  ACTION_TAKEN: 'action:taken',
  HAND_ENDED: 'hand:ended',
  SHOWDOWN: 'hand:showdown',
  ERROR: 'error',
  SEAT_UPDATE: 'table:seat_update',
  ATTENDANCE_UPDATE: 'attendance:update',
} as const;
