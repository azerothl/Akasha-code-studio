import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
const active = new Set();
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code !== "ESRCH";
  }
}
export async function autonomous(
  req,
  res,
  daemon,
  { base = path.join(os.homedir(), ".akasha-studio-runs"), spawn = fork } = {},
) {
  const reply = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host;
  if (
    !/^(localhost|127\.0\.0\.1):\d+$/.test(host) ||
    req.headers["x-studio-run"] !== "1" ||
    (req.method === "POST" && req.headers.origin !== "http://" + host) ||
    !["127.0.0.1", "localhost"].includes(new URL(daemon).hostname)
  )
    return reply(403, { error: "Accès local requis" });
  const projectId = req.url.split("/")[3];
  if (!uuid.test(projectId)) return reply(400, { error: "Projet invalide" });
  const dir = path.join(base, projectId);
  const record = path.join(dir, "status.json");
  const endpoint = daemon + "/api/studio/projects";
  const tickets = endpoint + "/" + projectId + "/tickets";
  async function api(url, method = "GET", body) {
    const r = await fetch(url, {
      method,
      signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok)
      throw Error("Akasha " + r.status + " " + (await r.text()).slice(0, 120));
    return r.json();
  }
  try {
    const prior = fs.existsSync(record)
      ? JSON.parse(fs.readFileSync(record, "utf8"))
      : null;
    const lock = path.join(dir, "owner");
    const occupied =
      active.has(projectId) ||
      (fs.existsSync(lock) && alive(Number(fs.readFileSync(lock, "utf8"))));
    if (prior?.status === "running" && !occupied) prior.status = "interrupted";
    if (req.method === "GET") {
      return reply(200, prior);
    }
    if (req.method !== "POST" || occupied)
      return reply(409, { error: "Projet occupé" });
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(lock)) fs.unlinkSync(lock);
    fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
    function release() {
      active.delete(projectId);
      fs.rmSync(lock, { force: true });
    }
    active.add(projectId);
    let ticket, job;
    function save(fields) {
      Object.assign(job, fields);
      fs.writeFileSync(record + ".tmp", JSON.stringify(job));
      fs.renameSync(record + ".tmp", record);
    }
    async function finish(ok, message) {
      try {
        const url = tickets + "/" + ticket.id;
        const latest = (await api(url)).ticket;
        if (
          latest.status !== "in_progress" ||
          latest.related_task_id ||
          latest.description !== ticket.description ||
          latest.title !== ticket.title ||
          JSON.stringify(latest.acceptance_criteria) !==
            JSON.stringify(ticket.acceptance_criteria)
        )
          throw Error("Ticket modifié pendant le travail");
        await api(url, "PATCH", { status: ok ? "review" : "blocked" });
        save({ status: ok ? "review" : "blocked", message });
      } catch (e) {
        save({ status: "blocked", message: e.message });
      } finally {
        release();
      }
    }
    try {
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        if (raw.length > 16000) throw Error("Demande trop longue");
      }
      const { brief, ticketId } = JSON.parse(raw);
      const project = (await api(endpoint)).projects.find(
        (p) => p.id === projectId,
      );
      if (
        !project ||
        !project.path ||
        fs.lstatSync(project.path).isSymbolicLink()
      )
        throw Error("Projet local introuvable");
      const allowed = new Set([
        ".git",
        "specs",
        ".akasha-studio.json",
        ".akasha-studio-tickets.json",
        "CODE_STUDIO_PLAN.md",
        "DESIGN.md",
      ]);
      const replay =
        uuid.test(ticketId) &&
        prior?.ticketId === ticketId &&
        ["blocked", "interrupted"].includes(prior.status);
      const checkpoint = replay && path.join(dir, ticketId + ".json");
      const state =
        checkpoint && fs.existsSync(checkpoint)
          ? JSON.parse(fs.readFileSync(checkpoint, "utf8"))
          : null;
      const expected =
        state?.project?.id === projectId && state.project.path === project.path
          ? state.accepted
          : {};
      function checkDirectory(prefix = "") {
        for (const name of fs.readdirSync(path.join(project.path, prefix))) {
          if (!prefix && allowed.has(name)) continue;
          const rel = prefix + name;
          const filename = path.join(project.path, rel);
          const info = fs.lstatSync(filename);
          if (
            info.isDirectory() &&
            Object.keys(expected).some((key) => key.startsWith(rel + "/"))
          ) {
            checkDirectory(rel + "/");
          } else if (
            !info.isFile() ||
            !Object.hasOwn(expected, rel) ||
            info.size !== Buffer.byteLength(expected[rel]) ||
            fs.readFileSync(filename, "utf8") !== expected[rel]
          ) {
            throw Error(
              "Le mode autonome nécessite un projet vide ou des fichiers identiques au point de reprise",
            );
          }
        }
      }
      checkDirectory();
      if (
        (await api(tickets)).items.some(
          (t) => t.status === "in_progress" && t.id !== ticketId,
        )
      )
        throw Error("Une tâche est déjà en cours");
      if (ticketId) {
        if (!uuid.test(ticketId)) throw Error("Ticket invalide");
        ticket = (await api(tickets + "/" + ticketId)).ticket;
        if (
          ["studio_planner", "studio_reviewer"].includes(ticket.assigned_agent)
        )
          throw Error("Ce ticket est réservé à la planification ou à la revue");
        if (
          ticket.related_task_id ||
          !(
            ticket.status === "todo" ||
            (replay && ["blocked", "in_progress"].includes(ticket.status))
          )
        )
          throw Error("Ticket non disponible");
        const deps = [
          ...(ticket.depends_on_ticket_ids || []),
          ticket.depends_on_ticket_id,
        ].filter(Boolean);
        for (const id of deps)
          if (
            !uuid.test(id) ||
            (await api(tickets + "/" + id)).ticket.status !== "done"
          )
            throw Error("Prérequis incomplet");
      } else {
        if (typeof brief !== "string" || !brief.trim() || brief.length > 12000)
          throw Error("Demande invalide");
        ticket = (
          await api(tickets, "POST", {
            title: brief.trim().slice(0, 90),
            description: brief,
            assigned_agent: "studio_fullstack",
            review_agent: "studio_reviewer",
            requested_by: "user",
            creation_key: "autonomous:" + randomUUID(),
          })
        ).ticket;
      }
      const text = [
        ticket.title,
        ticket.description,
        ...(ticket.acceptance_criteria || []).map((c) => c.text),
      ]
        .filter(Boolean)
        .join("\n");
      const file = path.join(dir, ticket.id + ".json");
      if (
        fs.existsSync(file) &&
        JSON.parse(fs.readFileSync(file, "utf8")).brief !== text
      )
        throw Error("Le ticket a changé. Créez un nouveau ticket.");
      if (ticket.status !== "in_progress")
        await api(tickets + "/" + ticket.id, "PATCH", {
          status: "in_progress",
        });
      job = {
        projectId,
        ticketId: ticket.id,
        status: "running",
        kind: "plan",
        step: 0,
        total: 0,
        message: "Planification",
      };
      save({});
      const worker = spawn(
        new URL("./studio-worker.mjs", import.meta.url),
        [],
        {
          windowsHide: true,
          stdio: ["ignore", "ignore", "ignore", "ipc"],
        },
      );
      let outcome;
      worker.on("message", (event) => {
        if (event.end) outcome = event;
        else save({ ...event, message: event.kind });
      });
      worker.once("error", (e) => {
        outcome = { message: e.message };
      });
      worker.once(
        "close",
        () =>
          void finish(
            !!outcome?.ok,
            outcome?.message || "Exécution interrompue",
          ),
      );
      worker.send({ text, file, project });
      reply(202, job);
    } catch (e) {
      if (job) await finish(false, e.message);
      else release();
      throw e;
    }
  } catch (e) {
    reply(400, { error: e.message });
  }
}
