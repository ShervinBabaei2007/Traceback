
import socket
import httpx

server = socket.socket()
server.bind(("127.0.0.1", 0))
server.listen(1)
port = server.getsockname()[1]
server.close()  # nothing listening -> connection refused

httpx.get(f"http://127.0.0.1:{port}/health")
