import test from "node:test";
import assert from "node:assert/strict";
import {
  validate,
  transaction,
  parseChanges,
  collectCompletion,
  failedHandler,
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
test("caller and dependency are checked together without changing the snapshot", () => {
  const files = {
    "app.py": "from helpers import load",
    "helpers.py": "def load(): return 1",
  };
  const changes = parseChanges(
    "FILE helpers.py\nSEARCH\ndef load():\nREPLACE\ndef read():\nEND\nFILE app.py\nSEARCH\nimport load\nREPLACE\nimport read\nEND",
  );
  assert.match(verify(plan, transaction(files, changes.slice(0, 1))), /load/);
  assert.equal(verify(plan, transaction(files, changes)), "");
  assert.throws(() =>
    transaction(files, [changes[0], { ...changes[1], before: "missing" }]),
  );
  assert.equal(files["helpers.py"], "def load(): return 1");
  assert.throws(() => parseChanges("FILE app.py\nSEARCH\nx\nREPLACE\ny"));
});
test("Ollama stream must finish before any file can be accepted", async () => {
  const piece = JSON.stringify({ message: { content: "début" } }) + "\n";
  const stream = (last) => new Blob([piece, last]).stream();
  assert.equal(await collectCompletion(stream('{"done":true}\n')), "début");
  await assert.rejects(collectCompletion(stream("")), /Incomplete/);
  await assert.rejects(
    collectCompletion(stream('{"done":true,"done_reason":"length"}\n')),
    /truncated/,
  );
});
test("recover a diff addition only with an exact remaining anchor", () => {
  const files = { "a.py": "def run():\n    return 3" };
  const patch = {
    path: "a.py",
    before: "def run():\n+    check()\n    return 3",
    after: "def run():\n    check()\n    return 3",
  };
  assert.equal(transaction(files, [patch])["a.py"], patch.after);
  assert.throws(() => transaction(files, [{ ...patch, after: "different" }]));
  assert.throws(() =>
    transaction({ "a.py": files["a.py"] + "\n" + files["a.py"] }, [patch]),
  );
});
test("duplicate calls require one unambiguous failing method and route", () => {
  const files = {
    "a.py":
      'def do_POST(self):\n    if path == "/a":\n        ok()\n    elif path == "/b":\n        ok()',
  };
  const edits = [{ path: "a.py", before: "ok()", after: "created()" }];
  assert.equal(
    transaction(files, edits, "POST /a 200\nTraceback")["a.py"],
    files["a.py"].replace("ok()", "created()"),
  );
  assert.throws(() => transaction(files, edits, "POST /a 200\npassed:3"));
  assert.throws(() => transaction(files, edits, "GET /a 200"));
});
test("the HTTP checker flags a second status line sent by a nested helper", () => {
  const files = {
    "app.py": `from http.server import BaseHTTPRequestHandler,HTTPServer
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
    self.send_response(200)
    self.send_header("Content-Type","text/html")
    self.end_headers()
    self.wfile.write(b'<html>'+b'x'*128)
 def do_POST(self):
    self.send_response(200)
    self.send_header("Set-Cookie","sid=123")
    self.send_response(201)
    self.end_headers()
HTTPServer(('127.0.0.1',8080),Handler).serve_forever()`,
  };
  assert.match(
    verify(
      plan,
      files,
      `def fresh(ctx):
    assert request('user','POST','/create',{})[0]==201
    assert request('user','GET','/')[0]==200
def restart(ctx):
    assert request('user','GET','/')[0]==200`,
    ),
    /Malformed HTTP headers on POST/,
  );
});
test("a failing route selects its actual handler instead of unrelated helpers", () => {
  const blocks = units({
    "app.py": `def unrelated():
    return 0
class Server:
    def do_POST(self):
        if self.path == "/create":
            self.save()
    def save(self):
        return 2
    def another(self):
        return 3`,
  });
  assert.equal(
    failedHandler(blocks, "GET /other 404\npassed:7\nPOST /create 400")
      .signature,
    "def save(self):",
  );
  assert.equal(failedHandler(blocks, "POST /create 400\npassed:8"), undefined);
});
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
test("native form failures identify the route and encoding even after JSON passes", () => {
  const files = {
    "app.py": `from http.server import BaseHTTPRequestHandler,HTTPServer
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
    self.send_response(200)
    self.send_header("Content-Type","text/html")
    self.end_headers()
    self.wfile.write(b'<html><body><form method="post" action="/create"><input name="name"><button>Create</button></form></body></html>')
 def do_POST(self):
    if "json" not in self.headers["Content-Type"]: return
    self.send_response(201)
    self.end_headers()
HTTPServer(('127.0.0.1',8080),Handler).serve_forever()`,
  };
  assert.match(
    verify(
      plan,
      files,
      `def fresh(ctx):
    assert request('user','POST','/create',{'name':'ok'})[0]==201
    for i in range(6):
        assert request('user','GET','/')[0]==200
def restart(ctx):
    assert request('user','GET','/')[0]==200`,
    ),
    /Browser form POST \/create .*x-www-form-urlencoded/,
  );
});
test("API checks see redirects while the browser follows them with cookies", () => {
  const files = {
    "app.py": `from http.server import BaseHTTPRequestHandler,HTTPServer
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
    self.send_response(200)
    self.send_header("Content-Type","text/html")
    self.end_headers()
    self.wfile.write(b'<html><body><form method="post" action="/create"><input name="name"><button>Create</button></form></body></html>'+self.headers.get("Cookie","").encode())
 def do_POST(self):
    self.send_response(302)
    self.send_header("Set-Cookie","sid=123; Path=/")
    self.send_header("Location","/")
    self.end_headers()
HTTPServer(('127.0.0.1',8080),Handler).serve_forever()`,
  };
  assert.equal(
    verify(
      plan,
      files,
      `def fresh(ctx):
    assert request('user','POST','/create',{'name':'ok'})[0]==302
    for i in range(6):
        assert 'sid=123' in request('user','GET','/')[1]
def restart(ctx):
    assert 'sid=123' not in request('user','GET','/')[1]`,
    ),
    "",
  );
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
