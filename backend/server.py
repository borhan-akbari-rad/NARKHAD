import os, json, time, sqlite3, threading, hashlib, hmac, secrets, csv, io
from pathlib import Path
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError
from urllib.parse import urlparse, parse_qs

ROOT=Path(__file__).resolve().parent.parent
def load_dotenv():
    envfile=ROOT/".env"
    if envfile.exists():
        for line in envfile.read_text(encoding="utf-8").splitlines():
            line=line.strip()
            if not line or line.startswith("#") or "=" not in line: continue
            k,v=line.split("=",1)
            os.environ.setdefault(k.strip(),v.strip().strip('"').strip("'"))
load_dotenv()
DB=ROOT/"data"/"narkhad.db"
CACHE=ROOT/"data"/"latest-toman.json"
SYMBOLS_URL="https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/symbols.json"
LATEST_URL="https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/latest-toman.json"
HISTORY_BASE="https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/history/"
REFRESH_SECONDS=int(os.getenv("REFRESH_SECONDS","300"))
ADMIN_USER=os.getenv("NARKHAD_ADMIN_USER","borhan")
ADMIN_PASSWORD=os.getenv("NARKHAD_ADMIN_PASSWORD","")
SECRET=os.getenv("NARKHAD_SECRET", "CHANGE-ME-"+secrets.token_hex(24))
state={"payload":None,"symbols":None,"last_ok":None,"last_attempt":None,"error":None,"busy":False}
lock=threading.Lock()
sessions={}
def db():
    c=sqlite3.connect(DB); c.row_factory=sqlite3.Row; return c
def init_db():
    with db() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS snapshots(id INTEGER PRIMARY KEY, fetched_at TEXT, published_at TEXT, symbol TEXT, price REAL, currency TEXT, stale INTEGER, source TEXT, raw TEXT)""")
        c.execute("""CREATE INDEX IF NOT EXISTS idx_snap_symbol_time ON snapshots(symbol,fetched_at)""")
        c.execute("""CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT)""")
        c.execute("""CREATE TABLE IF NOT EXISTS admin_log(id INTEGER PRIMARY KEY, at TEXT, action TEXT, detail TEXT)""")
def utcnow(): return datetime.now(timezone.utc).isoformat()
def get_json(url):
    req=Request(url,headers={"User-Agent":"NARKHAD/1.0 (+market dashboard)","Accept":"application/json"})
    with urlopen(req,timeout=25) as r:
        if r.status!=200: raise RuntimeError("HTTP "+str(r.status))
        return json.loads(r.read().decode("utf-8"))
def normalize_latest(payload):
    """Provider schema: data is an object containing category arrays, not a flat list."""
    if not isinstance(payload,dict):
        raise ValueError("API response is not a JSON object")
    root=payload.get("data")
    if isinstance(root,list):
        items=root
        published=(payload.get("meta") or {}).get("published_at")
    elif isinstance(root,dict):
        categories=root.get("categories",{})
        if not isinstance(categories,dict):
            raise ValueError("API categories object missing")
        items=[]
        for category_name, rows in categories.items():
            if isinstance(rows,list):
                for row in rows:
                    if isinstance(row,dict):
                        row=dict(row)
                        row.setdefault("category",category_name)
                        items.append(row)
        published=root.get("generated_at") or root.get("generated_at_jalali")
    else:
        raise ValueError("API data object missing")
    if not items:
        raise ValueError("API returned no market rows")
    return {"meta":{"published_at":published,"source":"Iran Market Data"},"data":items,"provider_data":payload}

def fetch(force=False):
    with lock:
        if state["busy"]: return
        if not force and state["last_attempt"] and time.time()-state["last_attempt"]<REFRESH_SECONDS: return
        state["busy"]=True; state["last_attempt"]=time.time()
    try:
        raw_payload=get_json(LATEST_URL)
        payload=normalize_latest(raw_payload)
        symbols=get_json(SYMBOLS_URL)
        items=payload["data"]
        with lock:
            state.update(payload=payload,symbols=symbols,last_ok=time.time(),error=None)
        CACHE.write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8")
        fetched=utcnow()
        with db() as c:
            for item in items:
                if not isinstance(item,dict) or not item.get("symbol"): continue
                c.execute("INSERT INTO snapshots(fetched_at,published_at,symbol,price,currency,stale,source,raw) VALUES(?,?,?,?,?,?,?,?)",
                    (fetched,payload.get("meta",{}).get("published_at"),item["symbol"],item.get("price"),item.get("currency"),int(bool(item.get("stale"))),item.get("source"),json.dumps(item,ensure_ascii=False)))
            c.execute("DELETE FROM snapshots WHERE id NOT IN (SELECT id FROM snapshots ORDER BY id DESC LIMIT 120000)")
    except Exception as e:
        with lock:
            state["error"]=str(e)
        if state["payload"] is None and CACHE.exists():
            try: state["payload"]=json.loads(CACHE.read_text(encoding="utf-8"))
            except Exception: pass
    finally:
        with lock: state["busy"]=False
def refresher():
    while True:
        fetch()
        time.sleep(30)
def make_token(user):
    nonce=secrets.token_urlsafe(24); msg=(user+"|"+nonce).encode()
    sig=hmac.new(SECRET.encode(),msg,hashlib.sha256).hexdigest()
    sessions[sig]={"user":user,"expires":time.time()+12*3600}
    return nonce+"."+sig
def verify_token(token):
    if not token or "." not in token: return False
    nonce,sig=token.rsplit(".",1)
    s=sessions.get(sig)
    return bool(s and s["expires"]>time.time() and hmac.compare_digest(sig,hmac.new(SECRET.encode(),(s["user"]+"|"+nonce).encode(),hashlib.sha256).hexdigest()))
def parse_body(handler):
    n=int(handler.headers.get("Content-Length","0"))
    if n>1_000_000: raise ValueError("request too large")
    return json.loads(handler.rfile.read(n) or b"{}")
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT/"frontend"),**kw)
    def end_headers(self):
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","strict-origin-when-cross-origin")
        super().end_headers()
    def send_json(self,obj,status=200,extra=None):
        b=json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(status); self.send_header("Content-Type","application/json; charset=utf-8"); self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(b)))
        if extra:
            for k,v in extra.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(b)
    def token(self):
        cookie=self.headers.get("Cookie","")
        for part in cookie.split(";"):
            if part.strip().startswith("narkhad_session="): return part.strip().split("=",1)[1]
        return ""
    def is_admin(self): return verify_token(self.token())
    def do_GET(self):
        p=urlparse(self.path); path=p.path
        if path=="/api/health":
            fetch()
            with lock:
                self.send_json({"ok":state["payload"] is not None,"api":"Iran Market Data","last_success":state["payload"].get("meta",{}).get("published_at") if state["payload"] else None,"last_checked":state["last_attempt"],"error":state["error"],"refresh_seconds":REFRESH_SECONDS})
            return
        if path=="/api/markets":
            fetch()
            with lock: payload=state["payload"]; err=state["error"]; symbols=state["symbols"]
            if payload is None: self.send_json({"ok":False,"error":err or "API unavailable","items":[]},503); return
            self.send_json({"ok":True,"meta":payload.get("meta",{}),"items":payload.get("data",[]),"symbols":symbols.get("data",[]) if isinstance(symbols,dict) else symbols,"error":err})
            return
        if path.startswith("/api/history/"):
            sym=path.rsplit("/",1)[-1]
            if not sym.replace("_","").isalnum(): self.send_json({"error":"invalid symbol"},400); return
            try:
                data=get_json(HISTORY_BASE+sym+".json")
                self.send_json({"ok":True,"history":data.get("data",[]),"meta":data.get("meta",{})})
            except Exception as e: self.send_json({"ok":False,"error":str(e),"history":[]},502)
            return
        if path=="/api/admin/status":
            if not self.is_admin(): self.send_json({"ok":False},401); return
            with db() as c:
                count=c.execute("SELECT COUNT(*) FROM snapshots").fetchone()[0]
                symbols=c.execute("SELECT COUNT(DISTINCT symbol) FROM snapshots").fetchone()[0]
                logs=c.execute("SELECT at,action,detail FROM admin_log ORDER BY id DESC LIMIT 20").fetchall()
            self.send_json({"ok":True,"snapshots":count,"symbols":symbols,"logs":[dict(x) for x in logs]}); return
        if path=="/api/export.csv":
            fetch()
            with lock: items=state["payload"].get("data",[]) if state["payload"] else []
            out=io.StringIO(); w=csv.writer(out); w.writerow(["symbol","name_fa","price","currency","change_pct","timestamp_tehran","source","stale"])
            for x in items: w.writerow([x.get(k,"") for k in ["symbol","name_fa","price","currency","change_pct","timestamp_tehran","source","stale"]])
            b=out.getvalue().encode("utf-8-sig")
            self.send_response(200); self.send_header("Content-Type","text/csv; charset=utf-8"); self.send_header("Content-Disposition",'attachment; filename="narkhad-market.csv"'); self.send_header("Content-Length",str(len(b))); self.end_headers(); self.wfile.write(b); return
        if path=="/": self.path="/index.html"
        super().do_GET()
    def do_POST(self):
        p=urlparse(self.path)
        try: body=parse_body(self)
        except Exception as e: self.send_json({"ok":False,"error":str(e)},400); return
        if p.path=="/api/admin/login":
            if not ADMIN_PASSWORD:
                self.send_json({"ok":False,"error":"ادمین هنوز رمز عبور تنظیم نکرده است. فایل .env را تنظیم کنید."},503); return
            user=str(body.get("username","")); password=str(body.get("password",""))
            if hmac.compare_digest(user,ADMIN_USER) and hmac.compare_digest(password,ADMIN_PASSWORD):
                token=make_token(user)
                with db() as c: c.execute("INSERT INTO admin_log(at,action,detail) VALUES(?,?,?)",(utcnow(),"login","successful"))
                secure="; Secure" if self.headers.get("X-Forwarded-Proto","").lower()=="https" else ""
                self.send_json({"ok":True,"user":user},200,{"Set-Cookie":f"narkhad_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200{secure}"})
            else: self.send_json({"ok":False,"error":"نام کاربری یا رمز عبور اشتباه است."},401)
            return
        if p.path=="/api/admin/logout":
            tok=self.token()
            if "." in tok: sessions.pop(tok.rsplit(".",1)[1],None)
            self.send_json({"ok":True},200,{"Set-Cookie":"narkhad_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"}); return
        if p.path=="/api/admin/refresh":
            if not self.is_admin(): self.send_json({"ok":False},401); return
            fetch(force=True)
            with db() as c: c.execute("INSERT INTO admin_log(at,action,detail) VALUES(?,?,?)",(utcnow(),"refresh","manual API refresh"))
            self.send_json({"ok":True}); return
        self.send_json({"ok":False,"error":"not found"},404)
def main():
    init_db()
    if not ADMIN_PASSWORD:
        print("WARNING: Set NARKHAD_ADMIN_PASSWORD in .env before enabling admin login.")
    threading.Thread(target=refresher,daemon=True).start()
    print("NARKHAD: http://127.0.0.1:8000")
    ThreadingHTTPServer(("0.0.0.0",int(os.getenv("PORT","8000"))),Handler).serve_forever()
if __name__=="__main__": main()
