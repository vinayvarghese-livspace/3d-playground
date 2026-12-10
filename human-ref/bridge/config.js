// Independent Answerly bridge configuration for Human Scale Reference standalone.
module.exports = {
  servicePort: Number(process.env.ANSWERLY_PORT) || 5175,
  answerlyPollMs: 2000,
  answerlyJobTimeoutMs: 5 * 60 * 1000,
  answerlyWorkspaceId: '00abf543-4fc6-4b57-b7c2-84c27d0cb14d',
  // Pages allowed to call the bridge. file:// pages send origin "null".
  allowedOrigins: [
    'null',
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
    /^https:\/\/[a-z0-9-]+\.github\.io$/i
  ]
};
