import socket, threading, sys, time

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 39271

def handle(conn):
    try:
        f = conn.makefile('rb')
        while True:
            line = f.readline()
            if not line:
                break
            req = line.decode('latin1').strip()
            headers = {}
            while True:
                h = f.readline().decode('latin1')
                if h in ('\r\n', '\n', ''):
                    break
                k, _, v = h.partition(':')
                headers[k.strip().lower()] = v.strip()
            n = int(headers.get('content-length', '0'))
            body = f.read(n) if n else b''
            print(f'[srv] {req} body={body!r}', flush=True)
            path = req.split(' ')[1] if ' ' in req else '/'
            if path.startswith('/ok-then-close'):
                conn.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}')
                conn.close()
                return
            if path.startswith('/reject'):
                # 401 without consuming the body, then close (like a gate that answers early)
                conn.sendall(b'HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n')
                conn.close()
                return
            if path.startswith('/die'):
                conn.close()   # server vanishes, no response
                return
            conn.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}')
    except Exception as e:
        print('[srv] err', e, flush=True)
    finally:
        try: conn.close()
        except Exception: pass

s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(('127.0.0.1', PORT)); s.listen(16)
print(f'[srv] listening {PORT}', flush=True)
while True:
    c, _ = s.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
