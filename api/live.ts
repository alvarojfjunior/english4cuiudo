import http from "http";
import { WebSocketServer } from "ws";
import { handleLiveConnection } from "./_lib/gemini.js";

const server = http.createServer();
const wss = new WebSocketServer({ server });

wss.on("connection", handleLiveConnection);

export default server;
