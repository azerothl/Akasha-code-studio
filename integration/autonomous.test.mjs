import test from "node:test";
import assert from "node:assert/strict";
import {
  validate,
  edit,
  preserves,
  verify,
  units,
} from "../bin/autonomous.mjs";
const plan = {
  runtime: "python3",
  entry: "app.py",
  files: [{ path: "app.py", depends: [] }],
  acceptance: ["restart"],
};
test("plan paths and dependency order", () => {
  assert.equal(validate(plan), plan);
  for (const path of [
    "../test.py",
    "/tmp/a.py",
    "a\\x",
    "con.py",
    ".git/config",
    "C:/x",
  ]) {
    assert.throws(() =>
      validate({ ...plan, entry: path, files: [{ path, depends: [] }] }),
    );
  }
  assert.throws(() =>
    validate({ ...plan, files: [{ path: "app.py", depends: ["future.py"] }] }),
  );
  assert.throws(() =>
    validate({ ...plan, files: [...plan.files, ...plan.files] }),
  );
});
test("repair is literal, scoped and reversible", () => {
  const original = { "app.py": "a = 1\nb = 1" };
  const patch = { path: "app.py", before: "a = 1", after: 'a = "$1"' };
  assert.equal(edit(original, patch)["app.py"], 'a = "$1"\nb = 1');
  assert.equal(original["app.py"], "a = 1\nb = 1");
  for (const change of [
    { before: "1" },
    { before: "other" },
    { path: "other" },
    { before: "" },
    { after: patch.before },
  ]) {
    assert.throws(() => edit(original, { ...patch, ...change }));
  }
});
test("loss of any previously passing assertion rejects candidate", () => {
  const a = "CHECKS fresh passed:1,passed:2\nCHECKS restart passed:9";
  assert.equal(preserves(a, a + ",passed:10"), true);
  assert.equal(preserves(a, a.replace("passed:2", "passed:8")), false);
  assert.equal(preserves(a, "syntax error"), false);
  assert.equal(preserves(a, a.split("\n")[0]), false);
});
test("offline runtime checks all files and catches syntax regression", () => {
  assert.equal(verify(plan, { "app.py": "print(123)" }), "");
  assert.match(
    verify(plan, { "app.py": "print(123)", "bad.py": "if:" }),
    /SyntaxError/,
  );
});
test("a process that never serves requests cannot pass", () => {
  assert.match(
    verify(plan, { "app.py": "pass" }, "assert True\nassert True\nassert True"),
    /server exited/,
  );
});

test("preserve indentation and reject invalid line ranges", () => {
  const files = { "app.py": "def f():\n    a = 1\n    return a\n" };
  const after = edit(files, {
    path: "app.py",
    before: "a = 1",
    after: "if True:\n    a = 2",
  });
  assert.match(after["app.py"], /    if True:\n        a = 2/);
  assert.throws(() =>
    edit(files, { path: "app.py", start: 0, end: 1, after: "other" }),
  );
  assert.throws(() =>
    edit(files, { path: "app.py", start: 1, end: 8, after: "other" }),
  );
});
test("real function index ignores missing symbols", () => {
  const list = units({
    "api.py":
      "import os\n\ndef one():\n    return 1\n\ndef two():\n    return 2\n",
  });
  assert.deepEqual(
    list.map((i) => i.signature),
    ["def one():", "def two():"],
  );
});
test("module contract catches a missing import before publication", () => {
  const files = {
    "app.py": "from helpers import load_all",
    "helpers.py": "def load(): pass",
  };
  assert.match(verify(plan, files), /load_all/);
  files["app.py"] = "from helpers import load";
  assert.equal(verify(plan, files), "");
});
test("a process restart resets process state while preserving storage", () => {
  const files = {
    "app.py": `from http.server import BaseHTTPRequestHandler,HTTPServer
import os
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200)
  self.send_header('Content-Type','text/html')
  self.end_headers()
  self.wfile.write(('<html>'+str(os.getpid())+' '*128+'</html>').encode())
HTTPServer(('127.0.0.1',8080),Handler).serve_forever()`,
  };
  const checks = `def fresh(ctx):
    status,ctx['page']=request('a','GET','/')
    for i in range(7):
        assert status==200
    assert ctx['page']
def restart(ctx):
    assert request('a','GET','/')[1]!=ctx['page']`;
  assert.equal(verify(plan, files, checks), "");
  assert.match(
    verify(plan, files, checks.replace("!=", "==")),
    /AssertionError/,
  );
});
