"""Educational knowledge base for beginner-friendly error explanations.

Everything here is deterministic and curated (no AI involved):

- ``GLOSSARY``: plain-language definitions of debugging vocabulary.
- ``CATEGORY_LESSONS``: per-category teaching material (what happened,
  the concept to learn, prevention tips, and progressive hints).
- ``EXAMPLE_ERRORS``: built-in Python/JS example errors for practice.
- ``build_lesson_context``: fills the six educational questions from a
  parsed trace, used by the baseline analysis and to enrich AI results.

The six questions every analysis answers:
  1. What happened?
  2. Where did it happen?
  3. Why did it happen?
  4. How can I fix it?
  5. What concept should I learn?
  6. How can I prevent it?
"""
from __future__ import annotations

from .parsers import ParsedTrace

# ---------------------------------------------------------------------------
# Glossary
# ---------------------------------------------------------------------------

GLOSSARY: dict[str, dict[str, str]] = {
    "stack trace": {
        "definition": "A list of the function calls that were active when an "
        "error happened. Read it bottom-up: the oldest call is at the bottom, "
        "the crash point is at the top.",
    },
    "exception": {
        "definition": "An object Python raises when something goes wrong at "
        "runtime. Each exception type (like TypeError) describes a kind of "
        "problem.",
    },
    "traceback": {
        "definition": "The printed report of an unhandled exception: the "
        "exception type, its message, and the stack trace.",
    },
    "runtime error": {
        "definition": "An error that only appears while the program is "
        "running, not while it is being written. The code is syntactically "
        "fine, but something is invalid at that moment.",
    },
    "syntax error": {
        "definition": "A mistake in the code's grammar — a missing bracket, "
        "a typo in a keyword. The program never starts because it cannot be "
        "parsed.",
    },
    "type error": {
        "definition": "An operation was applied to the wrong kind of value, "
        "like adding a number to a string, or calling something that is not "
        "a function.",
    },
    "variable": {
        "definition": "A named box that stores a value. 'Undefined' or "
        "'not defined' errors mean the box was never filled in (or never "
        "created) before it was used.",
    },
    "null / undefined / None": {
        "definition": "The absence of a value. Most crashes in real code are "
        "someone using a value that turns out to be empty when they expected "
        "data to be there.",
    },
    "dependency": {
        "definition": "A piece of code written by someone else that your "
        "program uses — an installed package or library. 'Module not found' "
        "means the dependency is missing or the name is misspelled.",
    },
    "import": {
        "definition": "The statement that loads a module (file or package) "
        "so its code can be used. Imports fail when the module is not "
        "installed or the path is wrong.",
    },
    "database": {
        "definition": "A system that stores structured data (tables of rows) "
        "so programs can read and write it. Errors like 'no such table' mean "
        "the schema the code expects does not match the database.",
    },
    "query": {
        "definition": "A request for data from a database, written in a "
        "language like SQL. A failed query usually means bad syntax, a "
        "missing table/column, or a constraint violation.",
    },
    "API": {
        "definition": "A way for one program to talk to another over the "
        "network. API errors often involve connectivity, authentication, or "
        "unexpected response shapes.",
    },
    "network error": {
        "definition": "A failure to reach another machine: the server is "
        "down, the address is wrong, a firewall blocks it, or the connection "
        "timed out.",
    },
    "timeout": {
        "definition": "The program waited for a response for too long and "
        "gave up. Common causes: slow service, heavy load, or a stuck "
        "connection.",
    },
    "configuration": {
        "definition": "Settings a program reads at startup — environment "
        "variables, config files, ports, file paths. Many 'mystery' errors "
        "are actually missing or wrong settings.",
    },
    "environment variable": {
        "definition": "A key/value setting provided by the operating system "
        "or a .env file. If one is missing, programs often crash with a "
        "'key not found' or 'is not set' error.",
    },
    "permission denied": {
        "definition": "The operating system refused an action (reading a "
        "file, binding a port) because the current user lacks rights for it.",
    },
    "stack frame": {
        "definition": "One line of a stack trace: a single function call "
        "with its file and line number. The top frame is where the error "
        "was raised.",
    },
    "fingerprint": {
        "definition": "A short ID computed from an error's type, message, "
        "and location. Identical fingerprints mean 'same bug', which lets "
        "Traceback group repeated occurrences.",
    },
    "log": {
        "definition": "A record of what a program did. Reading logs around "
        "the moment of a crash is one of the best debugging skills.",
    },
    "reproduce": {
        "definition": "Making an error happen again on purpose, with the "
        "smallest possible steps. You cannot reliably fix what you cannot "
        "reproduce.",
    },
    "regression": {
        "definition": "A bug that used to work and broke later — often after "
        "a change elsewhere. Tests exist to catch regressions early.",
    },
    "edge case": {
        "definition": "An unusual but valid input (empty list, zero, null) "
        "that code often forgets to handle. Most 'impossible' bugs are edge "
        "cases.",
    },
}

# ---------------------------------------------------------------------------
# Per-category lessons
# ---------------------------------------------------------------------------

CATEGORY_LESSONS: dict[str, dict] = {
    "database": {
        "label": "Database",
        "code_example": """# Illustrative: handle "no rows" before using a query result
row = cursor.fetchone()
if row is None:
    raise ValueError("no user with that id")  # decide your own contract""",
        "what_happened": "Your program asked the database for something it "
        "could not give: a table that does not exist, a row that violates a "
        "rule, or a connection that could not be made.",
        "concept": "database-schema",
        "concept_text": "Databases enforce a schema (the agreed shape of "
        "tables and columns). Code and schema must agree — mismatches are "
        "the most common database bug.",
        "prevention": [
            "Run migrations in order and verify the schema after deploying.",
            "Wrap database calls in try/except and log the failing query.",
            "Test against a real (empty) database, not just mocks.",
        ],
        "hints": [
            "Read the exception message after the colon — it usually names "
            "the missing table, column, or constraint.",
            "Check that migrations have actually been applied to this "
            "database (dev often differs from prod).",
            "The failing query is in the top frames. Reproduce it directly "
            "in a database client to see the raw error.",
        ],
    },
    "network": {
        "label": "Network",
        "code_example": """# Illustrative: always set timeouts; retry a bounded number of times
resp = requests.get(url, timeout=5)
if resp.status_code >= 500:
    time.sleep(2)  # back off, then retry once or twice — not forever
resp.raise_for_status()""",
        "what_happened": "Your program tried to talk to another machine (or "
        "service) and the connection failed: refused, reset, timed out, or "
        "the name could not be resolved.",
        "concept": "client-server",
        "concept_text": "Network code is a conversation between two "
        "programs. Either side can be down, slow, or misconfigured — your "
        "code can only control how it reacts.",
        "prevention": [
            "Add timeouts and retries with backoff to every network call.",
            "Health-check dependencies at startup and fail fast with a "
            "clear message.",
            "Log the target URL/host so failures are easy to diagnose.",
        ],
        "hints": [
            "Is the service you are calling actually running? Try it "
            "directly (browser, curl) outside your program.",
            "Check the host and port in the error — typos and wrong ports "
            "are extremely common.",
            "'Connection refused' means nothing is listening; 'timed out' "
            "means something is listening but not answering.",
        ],
    },
    "configuration": {
        "label": "Configuration",
        "code_example": """# Illustrative: fail fast with a message that says what to do
api_url = os.environ.get("API_URL")
if not api_url:
    raise SystemExit("API_URL is not set — copy .env.example to .env")""",
        "what_happened": "A setting your program needs is missing or wrong: "
        "a file path, an environment variable, a permission, or a port.",
        "concept": "environment-configuration",
        "concept_text": "Programs read settings from their environment. The "
        "same code can behave differently on two machines if their "
        "environments differ — that is why config is explicit and checked.",
        "prevention": [
            "Keep a .env.example listing every required variable.",
            "Validate configuration at startup and fail with a helpful "
            "message instead of crashing mid-request.",
            "Never hardcode paths or secrets; read them from config.",
        ],
        "hints": [
            "The error usually names the exact file, variable, or port that "
            "is missing — start there.",
            "Compare this machine's setup with one where it works (paths, "
            "permissions, env vars).",
            "Print or log the resolved config value at startup to see what "
            "the program actually read.",
        ],
    },
    "dependency": {
        "label": "Dependency",
        "code_example": r"""# Illustrative: install into the environment you actually run
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt""",
        "what_happened": "Your program tried to load a package or module "
        "that is not installed (or not importable) in this environment.",
        "concept": "package-management",
        "concept_text": "Dependencies live in per-project environments. "
        "'It works on my machine' usually means the environments differ — "
        "lockfiles exist to keep them identical.",
        "prevention": [
            "Commit a lockfile (requirements.txt / package-lock.json) and "
            "install from it.",
            "Use a virtual environment per project.",
            "After pulling new code, re-install dependencies before "
            "debugging anything else.",
        ],
        "hints": [
            "Check the exact module name in the error for typos and "
            "capitalisation.",
            "Is the package installed in the environment you are running? "
            "Check with pip list / npm ls.",
            "If it is installed, check you are not shadowing it with a "
            "local file of the same name.",
        ],
    },
    "authentication": {
        "label": "Authentication",
        "code_example": """# Illustrative: check identity and permission before the action
if not session.user:
    raise PermissionError("sign in first")
if not session.user.can_edit(document):
    raise PermissionError("this account may not edit that document")""",
        "what_happened": "A request was rejected because credentials were "
        "missing, wrong, expired, or lacked permission.",
        "concept": "authn-vs-authz",
        "concept_text": "Authentication proves who you are; authorization "
        "decides what you may do. 401/403 errors tell you which one failed.",
        "prevention": [
            "Store tokens securely and refresh them before expiry.",
            "Surface auth failures with actionable messages, not stack "
            "traces.",
            "Test with expired/invalid credentials, not just valid ones.",
        ],
        "hints": [
            "Check which credential the failing call uses and whether it is "
            "set in this environment.",
            "Expired tokens fail even though the code is correct — check "
            "token age and refresh logic.",
            "401 means 'who are you?', 403 means 'you may not do this' — "
            "they have different fixes.",
        ],
    },
    "type": {
        "label": "Type",
        "code_example": """# Illustrative: convert or validate at the boundary, once
age = int(raw_age)              # raises loudly on "abc"
if not isinstance(name, str):
    name = str(name)            # normalize before using it""",
        "what_happened": "A value was used as the wrong kind of thing — "
        "often something that turned out to be empty (None/undefined/null) "
        "when the code expected data.",
        "concept": "types-and-none",
        "concept_text": "Every value has a type. Bugs happen when a value "
        "arrives as a different type than expected — especially 'nothing'. "
        "Guard at the boundary, then trust the type inside.",
        "prevention": [
            "Validate inputs at the edge of your program (API, user input).",
            "Use type hints / TypeScript and run a checker.",
            "Handle the empty case explicitly instead of assuming data.",
        ],
        "hints": [
            "Find the variable named in the error and print its type and "
            "value just before the failing line.",
            "'Cannot read properties of undefined' means the thing before "
            "the dot is empty — check where it was supposed to be filled.",
            "Trace back: where should this value have been assigned? That "
            "assignment is the real bug location.",
        ],
    },
    "validation": {
        "label": "Validation",
        "code_example": "# Illustrative: validate early, at the boundary\nif not isinstance(page, int) or page < 1:\n    page = 1  # or raise ValueError(f\"bad page: {page!r}\")",
        "what_happened": "A value failed a check: wrong format, missing "
        "key, out-of-range index, or an assertion that no longer holds.",
        "concept": "input-validation",
        "concept_text": "Never trust data from outside your program. "
        "Validate early, at the boundary, with clear error messages — then "
        "the rest of the code can assume well-formed data.",
        "prevention": [
            "Validate at system boundaries (forms, APIs, config).",
            "Fail fast with messages that name the offending field.",
            "Write tests for invalid inputs, not just valid ones.",
        ],
        "hints": [
            "The error names the key, index, or format that failed — find "
            "where that value comes from.",
            "Log the actual input at the failure point; inputs are rarely "
            "what we assume.",
            "Ask: should this have been rejected earlier, at the boundary, "
            "with a friendlier message?",
        ],
    },
    "syntax": {
        "label": "Syntax",
        "code_example": "# Illustrative: a missing closing bracket\ndef greet(name):\n    return f\"hello {name}\"  # syntax errors stop the\n# whole file before any code runs — read the caret line",
        "what_happened": "The code could not be parsed: a bracket, quote, "
        "keyword, or indentation is wrong. The program never ran the "
        "offending line.",
        "concept": "parsing",
        "concept_text": "Computers read code as grammar. A single misplaced "
        "character breaks the whole file — which is why editors highlight "
        "syntax as you type.",
        "prevention": [
            "Let your editor/linter flag syntax before running.",
            "Keep indentation consistent (spaces vs tabs).",
            "When in doubt, run the parser on the smallest snippet.",
        ],
        "hints": [
            "The error gives a line number — look at that line AND the line "
            "before it (unclosed brackets often report late).",
            "Check for missing/extra quotes, brackets, commas, and colons.",
            "Compare with a nearby line that works — syntax errors are "
            "often copy-paste drift.",
        ],
    },
    "runtime": {
        "label": "Runtime",
        "code_example": "# Illustrative: guard the operation, not the symptom\nif denominator == 0:\n    raise ValueError(\"denominator must not be zero\")\nresult = numerator / denominator",
        "what_happened": "The code ran but hit an invalid operation at that "
        "moment: division by zero, infinite recursion, or an operation the "
        "environment could not complete.",
        "concept": "runtime-vs-compiletime",
        "concept_text": "Syntax errors are caught before running; runtime "
        "errors happen during execution, when actual values meet actual "
        "operations. Only real inputs reveal them.",
        "prevention": [
            "Check values before using them (divide-by-zero, empty lists).",
            "Add base cases and depth limits to recursive functions.",
            "Test with extreme inputs: zero, empty, huge, negative.",
        ],
        "hints": [
            "Find the operation in the top frame and ask: which value "
            "would make this invalid right now?",
            "Print the operands just before the failing line.",
            "For recursion errors, count how deep the calls go and find "
            "the missing base case.",
        ],
    },
    "resource": {
        "label": "Resource",
        "code_example": "# Illustrative: let context managers own the handle\nwith open(path) as f:  # closed for you, even on errors\n    data = f.read()",
        "what_happened": "The program ran out of something the system "
        "provides: memory, disk space, or open files.",
        "concept": "resource-management",
        "concept_text": "Every process has limits. Leaks (allocating "
        "without releasing) slowly exhaust them — which is why resources "
        "are acquired and released in pairs.",
        "prevention": [
            "Use context managers (with ... / try-finally) for files and "
            "connections.",
            "Stream large data instead of loading it all into memory.",
            "Monitor memory in long-running processes.",
        ],
        "hints": [
            "Identify the exhausted resource from the message (memory, "
            "disk, file descriptors).",
            "Look for things created in a loop but never closed or "
            "released.",
            "Reproduce with a smaller input; if it works small but not "
            "big, you have a leak or a loading-everything bug.",
        ],
    },
    "other": {
        "label": "Other",
        "code_example": "# Illustrative: narrow the failure down before fixing\ntry:\n    risky()\nexcept Exception:\n    import traceback; traceback.print_exc()  # full chain, real cause",
        "what_happened": "Something went wrong that does not fit a common "
        "pattern. The exception type and message are your best clues.",
        "concept": "systematic-debugging",
        "concept_text": "When the category is unclear, fall back to the "
        "scientific method: reproduce, form a hypothesis, test it with a "
        "log line or breakpoint, change one thing at a time.",
        "prevention": [
            "Add logging around unfamiliar code paths.",
            "Write a test that reproduces the error before fixing it.",
            "Read the exception type's documentation — it is authoritative.",
        ],
        "hints": [
            "Reproduce the error with the smallest input you can.",
            "Add a print/log line just before the top frame and inspect "
            "the values there.",
            "Search the exact exception message — someone has hit it "
            "before.",
        ],
    },
}

# ---------------------------------------------------------------------------
# Built-in example errors (for practice and the exercises page)
# ---------------------------------------------------------------------------

EXAMPLE_ERRORS: list[dict] = [
    {
        "id": "py-zero-division",
        "language": "python",
        "title": "Division by zero in a report average",
        "category": "runtime",
        "log": """Traceback (most recent call last):
  File "report.py", line 12, in average_score
    return total / len(scores)
  File "report.py", line 18, in <module>
    print(average_score([]))
ZeroDivisionError: division by zero
""",
        "what_happened": "The program divided a number by zero, because the "
        "list of scores was empty and len([]) is 0.",
        "where": "report.py, line 12, inside average_score — the expression "
        "total / len(scores).",
        "why": "The function assumed the list would never be empty. An "
        "empty list is a valid edge case that the code did not handle.",
        "fix_steps": [
            "Check for an empty list before dividing.",
            "Decide what an average of nothing means (0? None?) and "
            "document it.",
        ],
        "before_code": """def average_score(scores):
    total = sum(scores)
    return total / len(scores)  # crashes when scores == []""",
        "after_code": """def average_score(scores):
    if not scores:
        return None  # or 0.0 — decide and document the contract
    return sum(scores) / len(scores)""",
        "concept": "edge-case",
        "prevention": "Test functions with empty inputs. 'Empty list' is "
        "one of the most common real-world edge cases.",
        "hints": [
            "What is len([])?",
            "Guard the division with an emptiness check.",
            "Return a defined value for the empty case instead of "
            "dividing.",
        ],
    },
    {
        "id": "py-keyerror",
        "language": "python",
        "title": "KeyError from a missing dictionary key",
        "category": "validation",
        "log": """Traceback (most recent call last):
  File "profile.py", line 8, in greeting
    return f"Hello, {user['email']}!"
  File "profile.py", line 14, in <module>
    greeting({"name": "Ada"})
KeyError: 'email'
""",
        "what_happened": "The code looked up the key 'email' in a "
        "dictionary, but that dictionary only had a 'name' key.",
        "where": "profile.py, line 8, inside greeting — user['email'].",
        "why": "The dictionary came from somewhere (user input, an API) "
        "that did not guarantee an 'email' key. The code assumed it was "
        "there.",
        "fix_steps": [
            "Use user.get('email') and handle the missing case, or",
            "Validate the input earlier so missing keys are rejected with "
            "a clear message.",
        ],
        "before_code": """def greeting(user):
    return f"Hello, {user['email']}!"  # KeyError if 'email' missing""",
        "after_code": """def greeting(user):
    email = user.get("email")
    if not email:
        raise ValueError("user is missing an 'email'")
    return f"Hello, {email}!"
""",
        "concept": "input-validation",
        "prevention": "Validate data at the boundary where it enters your "
        "program, so the rest of the code can trust its shape.",
        "hints": [
            "Which key is missing? The error tells you: 'email'.",
            "dict.get() returns None instead of raising.",
            "Or validate the dictionary before using it.",
        ],
    },
    {
        "id": "py-type-none",
        "language": "python",
        "title": "TypeError: unsupported operand None + int",
        "category": "type",
        "log": """Traceback (most recent call last):
  File "cart.py", line 6, in total_price
    return subtotal + shipping
  File "cart.py", line 12, in <module>
    print(total_price(19.99, None))
TypeError: unsupported operand type(s) for +: 'float' and 'NoneType'
""",
        "what_happened": "The program tried to add a number to None "
        "(nothing). shipping was never given a value.",
        "where": "cart.py, line 6, inside total_price — subtotal + shipping.",
        "why": "None means 'no value'. The caller passed None (or a lookup "
        "returned nothing) and the function assumed a number would arrive.",
        "fix_steps": [
            "Find where shipping comes from and why it is None.",
            "Give it a sensible default or reject None explicitly.",
        ],
        "before_code": """def total_price(subtotal, shipping):
    return subtotal + shipping  # crashes if shipping is None""",
        "after_code": """def total_price(subtotal, shipping=0.0):
    if shipping is None:
        shipping = 0.0
    return subtotal + shipping""",
        "concept": "types-and-none",
        "prevention": "Use default arguments and type hints; decide what "
        "'no value' means for every parameter.",
        "hints": [
            "What does NoneType mean?",
            "Check the call site: what was passed as shipping?",
            "A default value or an explicit None check fixes it.",
        ],
    },
    {
        "id": "py-module-not-found",
        "language": "python",
        "title": "ModuleNotFoundError: package not installed",
        "category": "dependency",
        "log": """Traceback (most recent call last):
  File "app/main.py", line 3, in <module>
    import requests
ModuleNotFoundError: No module named 'requests'
""",
        "what_happened": "Python could not find the 'requests' package in "
        "the current environment, so the import failed before any code ran.",
        "where": "app/main.py, line 3 — the import statement itself.",
        "why": "The package is not installed in the environment being run "
        "(different machine, different virtualenv, or never installed).",
        "fix_steps": [
            "Install it: pip install requests.",
            "Make sure you installed into the environment you are "
            "running (check with pip show requests).",
        ],
        "before_code": "# app/main.py\nimport requests  # fails: not installed",
        "after_code": """# terminal
pip install requests

# app/main.py — unchanged, now the import succeeds
import requests""",
        "concept": "package-management",
        "prevention": "Keep a requirements.txt and install from it in every "
        "environment; use a virtualenv per project.",
        "hints": [
            "Read the error: which module is missing?",
            "Is it installed in THIS environment? pip show <name>.",
            "pip install <name>, then re-run.",
        ],
    },
    {
        "id": "py-file-not-found",
        "language": "python",
        "title": "FileNotFoundError from a wrong path",
        "category": "configuration",
        "log": """Traceback (most recent call last):
  File "loader.py", line 5, in load_config
    with open("config/settings.json") as f:
FileNotFoundError: [Errno 2] No such file or directory: 'config/settings.json'
""",
        "what_happened": "The program tried to open a file that does not "
        "exist at that path.",
        "where": "loader.py, line 5, inside load_config — the open() call.",
        "why": "Relative paths depend on the current working directory. "
        "Running from a different folder than expected breaks the path.",
        "fix_steps": [
            "Print the absolute path (os.path.abspath) to see where Python "
            "actually looked.",
            "Build paths relative to the script's location, or make the "
            "path configurable.",
        ],
        "before_code": """with open("config/settings.json") as f:
    ...  # breaks when run from another directory""",
        "after_code": """from pathlib import Path

CONFIG_PATH = Path(__file__).parent / "config" / "settings.json"
with open(CONFIG_PATH) as f:
    ...  # always relative to this file""",
        "concept": "environment-configuration",
        "prevention": "Never depend on the current working directory for "
        "file locations; derive paths from __file__ or config.",
        "hints": [
            "From which directory was the program started?",
            "os.path.abspath('config/settings.json') shows the real path.",
            "Anchor paths to the script location.",
        ],
    },
    {
        "id": "js-undefined-map",
        "language": "javascript",
        "title": "TypeError: cannot read 'map' of undefined",
        "category": "type",
        "log": """TypeError: Cannot read properties of undefined (reading 'map')
    at buildChart (/home/dev/app/src/charts/render.ts:88:23)
    at renderDashboard (/home/dev/app/src/charts/index.ts:12:5)
""",
        "what_happened": "The code called .map(...) on something that was "
        "undefined — you cannot call methods on 'nothing'.",
        "where": "render.ts, line 88, inside buildChart — the .map() call.",
        "why": "The value before .map() was supposed to be an array but "
        "arrived as undefined — often because an API response was missing "
        "a field or a fetch had not completed.",
        "fix_steps": [
            "Find the expression before .map() and log it.",
            "Guard it: (items ?? []).map(...) or an explicit check.",
            "Fix the upstream source so the array is actually provided.",
        ],
        "before_code": """function buildChart(data) {
  return data.items.map(toPoint);  // crashes if items is undefined
}""",
        "after_code": """function buildChart(data) {
  const items = data?.items ?? [];
  return items.map(toPoint);
}""",
        "concept": "types-and-none",
        "prevention": "Validate API responses at the boundary; use optional "
        "chaining and defaults instead of assuming shape.",
        "hints": [
            "What is before the dot in 'undefined.map'? That is the "
            "missing value.",
            "Log that expression to see what arrived instead.",
            "Provide a default: ?? [] or an if-check.",
        ],
    },
    {
        "id": "js-econnrefused",
        "language": "javascript",
        "title": "ECONNREFUSED connecting to a database",
        "category": "network",
        "log": """Error: connect ECONNREFUSED 127.0.0.1:5432
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1494:16)
""",
        "what_happened": "The program tried to open a TCP connection to "
        "127.0.0.1 on port 5432 and nothing accepted it.",
        "where": "The Node.js net module — the connection attempt itself "
        "(no application frame, because the failure is at connect time).",
        "why": "Nothing is listening on that port: the database server is "
        "not running, or it uses a different port/host.",
        "fix_steps": [
            "Check the database server is running (e.g. pg_isready).",
            "Verify host and port in your connection string.",
            "If it runs in Docker, check port publishing and network.",
        ],
        "before_code": """// .env
DATABASE_URL=postgres://localhost:5432/app  // server not running""",
        "after_code": """// terminal
pg_isready -h localhost -p 5432   # confirm the server answers

# .env — point at a server that is actually up
DATABASE_URL=postgres://localhost:5432/app""",
        "concept": "client-server",
        "prevention": "Health-check dependencies at startup and fail fast "
        "with a clear message instead of a raw socket error.",
        "hints": [
            "What does ECONNREFUSED mean? Nothing is listening.",
            "Is the database server running on that port?",
            "Check the connection string's host and port.",
        ],
    },
    {
        "id": "js-syntax-error",
        "language": "javascript",
        "title": "SyntaxError: unexpected token",
        "category": "syntax",
        "log": (
            "/home/dev/app/src/server.js:7\n"
            '  const greeting = "hello;\n'
            "                       ^\n\n"
            "SyntaxError: Invalid or unexpected token\n"
        ),
        "what_happened": "The JavaScript engine could not parse the file: "
        "a string was opened with a quote but never closed.",
        "where": "server.js, line 7 — the caret points at the offending "
        "token.",
        "why": "A missing closing quote makes the parser treat the rest of "
        "the file as part of the string, until something breaks.",
        "fix_steps": [
            "Close the quote: const greeting = \"hello\";",
            "Let your editor/linter catch unbalanced quotes as you type.",
        ],
        "before_code": """const greeting = \"hello;   // missing closing quote""",
        "after_code": """const greeting = \"hello\";""",
        "concept": "parsing",
        "prevention": "Use an editor with syntax highlighting and a "
        "linter; run the parser (node --check) before deploying.",
        "hints": [
            "Look at the caret position in the error.",
            "Which quote or bracket is unbalanced on that line?",
            "Close it, then re-run.",
        ],
    },
]

EXAMPLES_BY_ID = {ex["id"]: ex for ex in EXAMPLE_ERRORS}


# ---------------------------------------------------------------------------
# Six-question lesson context (deterministic)
# ---------------------------------------------------------------------------


def _describe_location(parsed: ParsedTrace) -> str:
    """Human-readable 'where' from the top stack frames."""
    top = [f for f in parsed.frames if f.file or f.function][:3]
    if not top:
        return "The log does not include stack frames, so the exact location "
        "is unknown."
    parts = []
    for f in top:
        where = f.file or "?"
        if f.function:
            where += f" in {f.function}()"
        if f.line:
            where += f", line {f.line}"
        parts.append(where)
    return " -> ".join(parts)


def build_lesson_context(parsed: ParsedTrace, category: str) -> dict:
    """Deterministic six-question teaching context for a parsed trace.

    Used by the baseline analysis (when AI is unavailable) and to fill gaps
    in AI results, so every analysis answers all six questions.
    """
    lesson = CATEGORY_LESSONS.get(category, CATEGORY_LESSONS["other"])
    exception_line = ""
    if parsed.exception_type:
        exception_line = f"{parsed.exception_type}"
        if parsed.message:
            exception_line += f": {parsed.message}"

    what_happened = lesson["what_happened"]
    if exception_line:
        what_happened = f"{exception_line} — {what_happened[0].lower()}{what_happened[1:]}"

    return {
        "what_happened": what_happened,
        "where_it_happens": _describe_location(parsed),
        "why": [
            "This is a hypothesis based on the error pattern; confirm it "
            "against your code before acting."
        ],
        "how_to_fix": lesson["hints"],
        "concept_to_learn": lesson["concept_text"],
        "how_to_prevent": lesson["prevention"],
        "hints": lesson["hints"],
        "category_label": lesson["label"],
        "code_example": lesson["code_example"],
    }


def glossary_list() -> list[dict]:
    """Glossary as a sorted list for the API."""
    return [
        {"term": term, **info} for term, info in sorted(GLOSSARY.items())
    ]


def category_lessons() -> list[dict]:
    """All category lessons for the learn pages."""
    return [
        {"category": key, **value} for key, value in CATEGORY_LESSONS.items()
    ]


def example_summaries() -> list[dict]:
    """Example errors without full detail (for listing)."""
    return [
        {
            "id": ex["id"],
            "language": ex["language"],
            "title": ex["title"],
            "category": ex["category"],
        }
        for ex in EXAMPLE_ERRORS
    ]
