import {it, expect} from "vitest";
import {serverAcceptance, serverFiles, serverProjectFiles, serverObjective} from "./serverBootstrap";

it("keeps the original request and leaves implementation to the agent", () => {
  const request = "Calendrier de réservation";
  expect(serverObjective(request).split("\n")[0]).toBe(request);
  expect(serverFiles["server.mjs"].trim()).toMatch(/^\/\/[^\n]+$/);
  expect(serverFiles["smoke.test.mjs"]).not.toContain(request);
});

it("checks both startup and syntax using the shipped scripts", () => {
  const {scripts} = JSON.parse(serverFiles["package.json"]);
  expect(scripts.build).toContain("--check server.mjs");
  expect(scripts.test).toContain("node smoke.test.mjs");
  expect(serverAcceptance.criteria.map(c => c.id)).toEqual(["server","build","startup"]);
});

it("tracks the server file without issuing prose DELETE commands", () => {
  const objective = serverObjective("Application HTTP");
  expect(objective).toContain("Écris seulement server.mjs");
  expect(objective).toContain("DELETE /items/:id");
  expect(objective).not.toMatch(/\bDELETE\s+[^/]/);
  expect(objective).toContain("req.method");
});

it("checks requested refusals without embedding arbitrary brief content", () => {
  const script=serverProjectFiles("Refus des noms vides et des fractions. SecretLabel")["smoke.test.mjs"];
  expect(script).toContain("StudioFraction");
  expect(script).toContain('"name":"   "');
  expect(script).not.toContain("SecretLabel");
  expect(serverProjectFiles("Accepter les fractions")["smoke.test.mjs"]).not.toContain("StudioFraction");
});
