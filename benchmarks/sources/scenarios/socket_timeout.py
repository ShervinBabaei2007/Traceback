
import socket, threading, time

server = socket.socket()
server.bind(("127.0.0.1", 0))
server.listen(1)
port = server.getsockname()[1]

client = socket.create_connection(("127.0.0.1", port), timeout=0.3)
client.settimeout(0.3)
try:
    client.recv(10)
except TimeoutError:
    pass
client.close()
server.close()

# now a real unhandled timeout
s2 = socket.socket()
s2.bind(("127.0.0.1", 0))
s2.listen(1)
c2 = socket.create_connection(s2.getsockname(), timeout=0.3)
c2.settimeout(0.05)
c2.recv(10)  # raises TimeoutError unhandled
