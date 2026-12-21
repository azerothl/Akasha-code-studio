import test from "node:test";
import assert from "node:assert/strict";
import { once, EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { autonomous } from "../bin/studio-jobs.mjs";

test("chat to blocked ticket, Kanban retry to review, origin and concurrency guards", async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "studio-jobs-"));
  const project = { id: randomUUID(), path: path.join(base, "project") };
  fs.mkdirSync(project.path);
  t.after(() => fs.rmSync(base, { recursive: true }));
  async function serve(fn) {
    const server = createServer(fn).listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return "http://127.0.0.1:" + server.address().port;
  }
  let ticket,
    worker,
    created = 0;
  const daemon = await serve(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    if (req.method === "POST") {
      created++;
      ticket = { ...JSON.parse(raw), id: randomUUID(), status: "todo" };
    }
    if (req.method === "PATCH") Object.assign(ticket, JSON.parse(raw));
    res.end(
      JSON.stringify({
        projects: [project],
        items: ticket ? [ticket] : [],
        ticket,
      }),
    );
  });
  const spawn = () => {
    worker = new EventEmitter();
    worker.send = ({ file, text }) => {
      fs.writeFileSync(
        file,
        JSON.stringify({
          project,
          brief: text,
          accepted: { "src/app.py": "original" },
        }),
      );
    };
    return worker;
  };
  const origin = await serve((req, res) =>
    autonomous(req, res, daemon, { base, spawn }),
  );
  const request = (body, from = origin) =>
    fetch(origin + "/api/autonomous/" + project.id, {
      method: body ? "POST" : "GET",
      headers: { origin: from, "x-studio-run": "1" },
      body: JSON.stringify(body),
    });
  async function finish(ok, status) {
    worker.emit("message", { end: true, ok, message: "finished" });
    worker.emit("close");
    for (let i = 0; i < 50; i++) {
      if ((await (await request()).json()).status === status) break;
      await wait(10);
    }
    assert.equal(ticket.status, status);
  }
  const chat = { brief: "Build a new project" };
  assert.equal((await request(chat, "http://other.invalid")).status, 403);
  assert.equal((await request(chat)).status, 202);
  assert.equal(ticket.status, "in_progress");
  assert.equal((await request(chat)).status, 409);
  await finish(false, "blocked");
  fs.mkdirSync(path.join(project.path, "src"));
  const published = path.join(project.path, "src/app.py");
  fs.writeFileSync(published, "modified");
  assert.equal((await request({ ticketId: ticket.id })).status, 400);
  assert.equal(fs.readFileSync(published, "utf8"), "modified");
  fs.writeFileSync(published, "original");
  assert.equal((await request({ ticketId: ticket.id })).status, 202);
  await finish(true, "review");
  assert.equal(created, 1);
  fs.writeFileSync(path.join(project.path, "existing.txt"), "keep");
  assert.equal((await request(chat)).status, 400);
  assert.equal(created, 1);
});
