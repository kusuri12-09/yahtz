import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { YahtzeeRoom } from "./rooms/YahtzeeRoom";

const app = express();
app.get("/health", (_request, response) => {
  response.json({ ok: true });
});
app.use(express.static(fileURLToPath(new URL("../dist", import.meta.url))));
const http = createServer(app);
const server = new Server({
  transport: new WebSocketTransport({ server: http, maxPayload: 4096 }),
  greet: false,
});
server.define("yahtzee", YahtzeeRoom);
const port = Number(process.env.PORT ?? 2567);
await server.listen(port, process.env.HOST ?? "0.0.0.0");
console.log(`Yahtzee server: http://localhost:${port}`);
