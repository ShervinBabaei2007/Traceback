
import sqlite3
con = sqlite3.connect(":memory:")
con.execute("CREATE TABLE u (id INTEGER PRIMARY KEY, name TEXT UNIQUE)")
con.execute("INSERT INTO u (name) VALUES ('a')")
con.execute("INSERT INTO u (name) VALUES ('a')")
