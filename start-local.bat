@echo off
setlocal
cd /d "%~dp0"
python -c "import webbrowser; from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler; ThreadingHTTPServer.request_queue_size = 64; server = ThreadingHTTPServer(('127.0.0.1', 8765), SimpleHTTPRequestHandler); webbrowser.open('http://127.0.0.1:8765/quiz.html'); server.serve_forever()"
if errorlevel 1 pause
