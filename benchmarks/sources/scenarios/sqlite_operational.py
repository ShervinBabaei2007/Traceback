
import sqlite3
con = sqlite3.connect(":memory:")
con.execute("SELECT * FROM missing_table")
