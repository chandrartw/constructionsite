#!/bin/sh
# Double-click to play Ridgeline Works on macOS. On Linux, run ./Play.command
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-8000}"

browse() {
  [ -n "$NO_BROWSER" ] && return
  if command -v open >/dev/null 2>&1; then open "$1"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1
  fi
}
page() { curl -s --noproxy '*' --max-time 2 "http://localhost:$1/" 2>/dev/null; }

# The port stays the same whenever possible: the browser keeps saved games per address.
last=$((PORT + 9))
while :; do
  body=$(page "$PORT"); code=$?
  case "$body" in *"Ridgeline Works"*) echo "  The game is already running at http://localhost:$PORT/"; browse "http://localhost:$PORT/"; exit 0;; esac
  [ "$code" = 7 ] && break
  PORT=$((PORT + 1))
  [ "$PORT" -gt "$last" ] && { echo "  No free port found."; exit 1; }
done
URL="http://localhost:$PORT/"

# On macOS python3 is only a prompt to install tools until they are there; Ruby is built in.
python_ok() { command -v python3 >/dev/null 2>&1 && { [ "$(uname)" != Darwin ] || [ "$(command -v python3)" != /usr/bin/python3 ] || xcode-select -p >/dev/null 2>&1; }; }

if python_ok; then
  python3 - "$PORT" <<'PY' &
import http.server, sys
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
PY
elif command -v ruby >/dev/null 2>&1 && ruby -rwebrick -e 1 2>/dev/null; then
  ruby -rwebrick -e 'm = WEBrick::HTTPUtils::DefaultMimeTypes.merge("js" => "text/javascript", "mjs" => "text/javascript", "json" => "application/json", "webp" => "image/webp", "woff2" => "font/woff2"); WEBrick::HTTPServer.new(BindAddress: "127.0.0.1", Port: ARGV[0].to_i, DocumentRoot: Dir.pwd, MimeTypes: m, AccessLog: [], Logger: WEBrick::Log.new(File::NULL)).start' "$PORT" &
elif command -v npx >/dev/null 2>&1; then
  npx --yes http-server . -a 127.0.0.1 -p "$PORT" -c-1 -s &
else
  echo "  Python 3 is needed to play. Get it from https://www.python.org/downloads/ and try again."; exit 1
fi
SERVER=$!
trap 'kill $SERVER 2>/dev/null; exit 0' INT TERM HUP
i=0; until page "$PORT" | grep -q "Ridgeline Works"; do i=$((i + 1)); [ $i -gt 60 ] && { echo "  The server did not start."; kill $SERVER 2>/dev/null; exit 1; }; sleep .5; done
echo; echo "  Ridgeline Works is running at $URL"; echo "  Keep this window open while you play. Close it to stop."; echo
browse "$URL"
wait $SERVER
