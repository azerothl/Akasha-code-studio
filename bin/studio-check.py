"""Run in the offline test container only. Project files never mount the host."""

import json, os, sys, pathlib, subprocess, socket, time, urllib.request, ast

data = json.load(sys.stdin)
root = pathlib.Path("/tmp/work")
root.mkdir()
os.chdir(root)


def run(*args, timeout=8):
    subprocess.run(args, check=True, timeout=timeout, stdin=subprocess.DEVNULL)


for name, text in data["files"].items():
    target = pathlib.Path(name)
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(text)
    if name.endswith(".py"):
        ast.parse(text, filename=name)
    if name.endswith((".mjs", ".js", ".cjs")):
        run("node", "--check", name)
# Check cross-module symbols as soon as both sides have been generated.
for name, text in data["files"].items():
    if not name.endswith(".py"):
        continue
    for node in ast.parse(text).body:
        if not isinstance(node, ast.ImportFrom) or node.level or not node.module:
            continue
        target = node.module.replace(".", "/") + ".py"
        if target not in data["files"]:
            continue
        if not data.get("test"):
            # Validation imports must never pre-seed the HTTP test database.
            run(
                "python3",
                "-c",
                "import importlib,sys;m=importlib.import_module(sys.argv[1]);[getattr(m,n) for n in sys.argv[2:]]",
                node.module,
                *[symbol.name for symbol in node.names if symbol.name != "*"]
            )
if data.get("test"):
    test = data["test"]
    if sum(isinstance(n, ast.Assert) for n in ast.walk(ast.parse(test))) < 3:
        raise ValueError("Missing assertions")

    class Progress(ast.NodeTransformer):
        def visit_Assert(self, node):
            receipt = ast.parse("print('passed:%s',flush=True)" % node.lineno).body[0]
            return [node, receipt]

    # The runner owns HTTP cookies, database lifetime and the restart boundary.
    test = (
        """import json,sys,urllib.request,urllib.error,http.cookiejar
clients={}
calls=[]
class ApiRedirects(urllib.request.HTTPRedirectHandler):
    # API checks need the original status. Browser probes follow redirects normally.
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return None
jars={}
def request(actor,method,path,body=None):
    assert path.startswith('/') and not path.startswith('//')
    jar=jars.setdefault(actor,http.cookiejar.CookieJar())
    op=clients.setdefault(actor,urllib.request.build_opener(ApiRedirects(),urllib.request.HTTPCookieProcessor(jar)))
    req=urllib.request.Request('http://127.0.0.1:8080'+path,method=method,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json','Accept':'application/json'})
    try:
        r=op.open(req,timeout=4)
    except urllib.error.HTTPError as error:
        r=error
    assert not r.headers.defects, f'Malformed HTTP headers on {method} {path}: {r.headers.defects}. Check caller and response helpers together. Send exactly one status line before all headers, including Set-Cookie. Then end headers once before the body.'
    raw=r.read(1000000).decode()
    try:
        content=json.loads(raw)
    except ValueError:
        content=raw
    print(method,path,r.status,flush=True)
    if method=='POST' and (200<=r.status<300 or r.status in (301,302,303,307,308)): calls.append((actor,path,body))
    return r.status,content
"""
        + ast.unparse(Progress().visit(ast.parse(test)))
        + """
if sys.argv[1]=='fresh':
    ctx={}
    fresh(ctx)
    from html.parser import HTMLParser
    from urllib.parse import urljoin,urlparse
    forms=set()
    scripts=[]
    class Links(HTMLParser):
        def handle_starttag(self,tag,attrs):
            if tag=='script': scripts.append(True)
            if tag=='form' and dict(attrs).get('method','').lower()=='post':
                forms.add(dict(attrs).get('action'))
            url=dict(attrs).get('href','')
            if tag=='a' and url.startswith('/') and not url.startswith('//') and 'logout' not in url.lower():
                urls.add(url)
    clients={actor:urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar)) for actor,jar in jars.items()}
    clients['__anonymous_probe__']=urllib.request.build_opener()
    for client in clients.values():
        urls=set()
        def page(url):
            try:
                r=client.open(urllib.request.Request('http://127.0.0.1:8080'+url,headers={'Accept':'text/html'}),timeout=4)
            except urllib.error.HTTPError as error:
                raise AssertionError(f'Browser GET {url} with Accept text/html returned {error.code}. Serve working HTML while preserving the JSON API.') from None
            assert 'text/html' in r.headers.get('Content-Type',''), 'Browser navigation should return HTML at '+url
            return r.read(1000000).decode()
        Links().feed(page('/'))
        for url in sorted(urls)[:10]: Links().feed(page(url))
    if not scripts and calls:
        missing=sorted(set(path for _,path,body in calls if body and path not in forms))
        assert not missing, 'No HTML form for successful operations: '+str(missing)
        with open('/tmp/calls.json','w') as stream:json.dump(calls,stream)
    with open('/tmp/qa-state.json','w') as stream: json.dump(ctx,stream)
elif sys.argv[1]=='forms':
    import urllib.parse
    with open('/tmp/calls.json') as stream:
        calls=json.load(stream)
    for actor,path,body in calls:
        op=clients.setdefault(actor,urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())))
        req=urllib.request.Request('http://127.0.0.1:8080'+path,data=urllib.parse.urlencode(body or {}).encode(),headers={'Accept':'text/html'})
        try:
            response=op.open(req,timeout=4)
        except (OSError,urllib.error.URLError) as exc:
            raise AssertionError(f'Browser form POST {path} (application/x-www-form-urlencoded, Accept text/html) failed: {exc}. Decode form fields as well as JSON and return HTML or redirect on success.') from None
        with response as r:
            assert 'text/html' in r.headers.get('Content-Type',''), 'Form POST '+path+' returned raw data. Use a redirect or HTML for browsers. Keep JSON for API clients.'
            print('passed:form'+path,flush=True)
else:
    with open('/tmp/qa-state.json') as stream: restart(json.load(stream))
"""
    )
    for phase in ("fresh", "restart", "forms"):
        if phase == "forms":
            if not pathlib.Path("/tmp/calls.json").exists():
                continue
            # Replay successes against an empty store to exercise real form encoding.
            os.mkdir("/tmp/browser")
            os.chdir("/tmp/browser")
            for name, text in data["files"].items():
                pathlib.Path(name).parent.mkdir(exist_ok=True, parents=True)
                pathlib.Path(name).write_text(text)
        p = subprocess.Popen([data["runtime"], data["entry"]], stdin=subprocess.DEVNULL)
        try:
            for _ in range(60):
                if p.poll() is not None:
                    raise RuntimeError("server exited")
                try:
                    with socket.create_connection(("127.0.0.1", 8080), 0.2):
                        break
                except OSError:
                    time.sleep(0.1)
            with urllib.request.urlopen("http://127.0.0.1:8080/", timeout=4) as page:
                html = page.read(1000000).lower()
                assert b"<" in html and len(html) > 90, "No web UI"
            result = subprocess.run(
                ["python3", "-c", test, phase],
                capture_output=True,
                timeout=20,
                text=True,
            )
            receipts = [
                line
                for line in result.stdout.splitlines()
                if line.startswith("passed:")
            ]
            print("CHECKS", phase, ",".join(receipts), flush=True)
            if result.returncode:
                print(result.stdout[-700:], result.stderr[-1100:], file=sys.stderr)
                raise SystemExit(1)
            assert len(receipts) >= (7 if phase == "fresh" else 1), "No executed checks"
            assert p.poll() is None
        finally:
            p.terminate()
            try:
                p.wait(2)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()
