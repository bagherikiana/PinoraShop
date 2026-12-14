import os
from pathlib import Path

import psycopg

with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5) as conn:
    conn.execute(Path(__file__).with_name("038_support_tickets.sql").read_text())
