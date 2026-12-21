import { run } from "./autonomous.mjs";
import fs from "node:fs";
process.once("disconnect", () => process.exit(1));
process.once("message", async ({ text, file, project }) => {
  try {
    await run(text, file, project.name, project);
    const { plan } = JSON.parse(fs.readFileSync(file, "utf8"));
    process.send({
      end: true,
      ok: true,
      message:
        "Contrôles réussis. À réviser. Démarrage avec " +
        plan.runtime +
        " " +
        plan.entry,
    });
  } catch (e) {
    process.send({ end: true, ok: false, message: e.message.slice(-350) });
  } finally {
    process.removeAllListeners("disconnect");
    process.disconnect();
  }
});
