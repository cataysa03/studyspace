// Base URL of the backend web server (nginx reverse proxy in front of the Node.js API).
// The API runs on port 8081 of the same host that serves the frontend (8080).
export const API_BASE = `${location.protocol}//${location.hostname}:8081/api`;
