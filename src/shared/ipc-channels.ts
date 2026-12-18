export const IPC_CHANNELS = {
  APP_GET_SNAPSHOT: 'app:get-snapshot',
  HARNESS_REFRESH: 'harness:refresh',
  PROJECT_PICK_AND_ADD: 'project:pick-and-add',
  PROJECT_ADD_PATH: 'project:add-path',
  PROJECT_REMOVE: 'project:remove',
  PROJECT_REFRESH_GIT: 'project:refresh-git',
  SESSION_CREATE: 'session:create',
  SESSION_DELETE: 'session:delete',
  SESSION_RENAME: 'session:rename',
  SESSION_SET_PERMISSION_MODE: 'session:set-permission-mode',
  SESSION_GET_MESSAGES: 'session:get-messages',
  SESSION_GET_PENDING_PERMISSIONS: 'session:get-pending-permissions',
  SESSION_SEND_MESSAGE: 'session:send-message',
  SESSION_STOP: 'session:stop',
  SESSION_RESPOND_PERMISSION: 'session:respond-permission',
  SESSION_EVENT: 'session:event'
} as const
