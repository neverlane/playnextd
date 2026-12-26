"""python3 -m unittest discover tests"""
import base64, hashlib, json, os, re, socket, struct, subprocess, sys, tempfile, time, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPOTIFY = "https://xpui.app.spotify.com"
with open(ROOT + "/extension/manifest.json") as f:
    KEY = base64.b64decode(json.load(f)["key"])
WEB = "chrome-extension://" + "".join(chr(97 + int(c, 16)) for c in hashlib.sha256(KEY).hexdigest()[:32])


def track(n, **more):
    return {"uri": f"u{n}", "uid": str(n), "title": f"T{n}", "artist": "A&B", "art": "https://x/y.jpg", "queued": False, **more}


class Playnextd(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        d = self.dir.name
        self.env = {**os.environ, "HOME": d, "XDG_RUNTIME_DIR": d, "XDG_STATE_HOME": d, "XDG_DATA_HOME": d,
                    "XDG_CONFIG_HOME": d, "PLAYNEXTD_PORT": str(self.port)}
        self.running = []
        self.daemon = self.start("run")
        for _ in range(100):
            if os.path.exists(d + "/playnextd.sock"):
                break
            time.sleep(0.05)
        with open(d + "/playnextd/token") as f:
            self.token = f.read()

    def tearDown(self):
        for p in self.running:
            p.kill()
            p.communicate()
        self.dir.cleanup()

    def start(self, *args):
        p = subprocess.Popen([sys.executable, ROOT + "/playnextd", *args], env=self.env, text=True,
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.running.append(p)
        return p

    def run_(self, *args):
        return subprocess.run([sys.executable, ROOT + "/playnextd", *args], env=self.env, text=True, capture_output=True, timeout=10)

    def sender(self, origin, token=None):
        s = socket.create_connection(("127.0.0.1", self.port), 5)
        self.addCleanup(s.close)
        s.sendall(f"GET /{self.token if token is None else token} HTTP/1.1\r\nOrigin: {origin}\r\nSec-WebSocket-Key: eA==\r\n\r\n".encode())
        head = b""
        while not head.endswith(b"\r\n\r\n"):
            head += s.recv(1)
        return s, head.split(b" ")[1]

    def send(self, s, msg):
        data = json.dumps(msg).encode()
        s.sendall(b"\x81\xfe" + struct.pack(">H", len(data)) + b"\0\0\0\0" + data)

    def test_strangers_are_refused(self):
        self.assertEqual(self.sender("https://evil.example")[1], b"403")
        self.assertEqual(self.sender(WEB, "wrong")[1], b"403")
        self.assertEqual(self.sender(WEB, "\xe9")[1], b"403")
        self.assertEqual(self.sender(WEB)[1], b"101")

    def test_files_are_private(self):
        for name in ("playnextd.sock", "playnextd/token"):
            self.assertEqual(os.stat(f"{self.dir.name}/{name}").st_mode & 0o077, 0)

    def test_queue_comes_out_and_orders_go_back(self):
        web, _ = self.sender(WEB)
        self.send(web, {"playing": True, "now": "Now", "queue": [track(1), track(2, art="javascript:x", extra=1, title="x" * 999)]})
        w = self.start("watch")
        got = json.loads(w.stdout.readline())
        self.assertEqual((got["source"], got["playing"], got["now"], got["queue"][0]), ("web", True, "Now", track(1)))
        self.assertEqual((got["queue"][1]["art"], len(got["queue"][1]["title"]), "extra" in got["queue"][1]), ("", 300, False))
        w.stdin.write('nonsense\n[]\n{"source": "web", "uri": "u2", "uid": "2"}\n')
        w.stdin.flush()
        size = web.recv(2)[1]
        self.assertEqual(json.loads(web.recv(size)), {"uri": "u2", "uid": "2"})
        web.close()
        self.assertIsNone(json.loads(w.stdout.readline())["queue"])

    def test_the_playing_source_wins(self):
        spotify, _ = self.sender(SPOTIFY)
        web, _ = self.sender(WEB)
        self.send(spotify, {"playing": True, "queue": [track(1)]})
        self.send(web, {"playing": False, "queue": [track(2)]})
        time.sleep(0.3)
        self.assertEqual(self.run_("list").stdout, " 1  A&B - T1\n")
        self.assertEqual(self.run_("play", "1").returncode, 0)
        size = spotify.recv(2)[1]
        self.assertEqual(json.loads(spotify.recv(size))["uri"], "u1")
        self.assertEqual(self.run_("play", "2").returncode, 1)

    def test_waybar(self):
        web, _ = self.sender(WEB)
        self.send(web, {"playing": True, "queue": [track(1), track(2)]})
        got = json.loads(self.start("waybar").stdout.readline())
        self.assertEqual(got, {"text": "A&amp;B - T1", "tooltip": "1. A&amp;B - T1\n2. A&amp;B - T2", "class": "web"})

    def test_readers_survive_a_restart(self):
        web, _ = self.sender(WEB)
        self.send(web, {"queue": [track(1)]})
        w = self.start("watch")
        w.stdout.readline()
        self.daemon.kill()
        self.daemon.wait()
        self.assertIsNone(json.loads(w.stdout.readline())["queue"])
        self.start("run")   # the old socket file is still there
        for _ in range(100):
            try:
                web, _ = self.sender(WEB)
                break
            except OSError:
                time.sleep(0.05)
        self.send(web, {"queue": [track(3)]})
        self.assertEqual(json.loads(w.stdout.readline())["queue"][0]["title"], "T3")

    def test_a_second_daemon_stops(self):
        got = self.run_("run")
        self.assertEqual(got.returncode, 1)
        self.assertIn("running already", got.stderr)
        self.assertEqual(self.run_("list").returncode, 0)

    def test_setup(self):
        self.assertEqual(self.run_("setup", "browser").returncode, 0)
        self.assertEqual(self.run_("setup", "spotify").returncode, 0)
        for name in ("playnextd/extension/config.js", "spicetify/Extensions/playnextd.js"):
            path = f"{self.dir.name}/{name}"
            with open(path) as f:
                text = f.read()
            self.assertTrue(self.token in text and str(self.port) in text and not re.search("@(PORT|TOKEN)@", text))
            self.assertEqual(os.stat(path).st_mode & 0o077, 0)


if __name__ == "__main__":
    unittest.main()
