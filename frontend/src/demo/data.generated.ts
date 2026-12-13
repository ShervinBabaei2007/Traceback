// AUTO-GENERATED — do not edit by hand.
// Regenerate: PYTHONPATH=backend backend/.venv/bin/python frontend/scripts/generate_demo_data.py
//
// Every analysis below was produced by the REAL Traceback pipeline
// (parser -> categorizer -> fingerprinter -> deterministic baseline).
// No AI server was involved, and no user data is included.
// The public demo labels all of this content as demo data.

export interface DemoFrame {
  file: string | null
  function: string | null
  line: number | null
  column: number | null
  raw: string
}

export interface DemoBaselineAnalysis {
  summary: string
  what_happened: string
  where_it_happens: string
  why: string[]
  how_to_fix: string[]
  code_example: string
  concept_to_learn: string
  how_to_prevent: string[]
  hints: string[]
  root_causes: string[]
  evidence: string[]
  recommendations: string[]
  source: 'baseline'
  mode: string
}

export interface DemoExample {
  id: string
  title: string
  language: string
  category: string
  log: string
  exception_type: string | null
  message: string | null
  fingerprint: string
  severity: string
  frames: DemoFrame[]
  exercise: {
    what_happened: string
    where: string
    why: string
    fix_steps: string[]
    before_code: string
    after_code: string
    concept: string
    prevention: string
  }
  hints: string[]
  baseline_analysis: DemoBaselineAnalysis
}

export interface DemoFingerprintEntry {
  log: string
  fingerprint: string
  exception_type: string | null
  message: string | null
}

export const DEMO_EXAMPLES: DemoExample[] = [
  {
    "id": "py-zero-division",
    "title": "Division by zero in a report average",
    "language": "python",
    "category": "runtime",
    "log": "Traceback (most recent call last):\n  File \"report.py\", line 12, in average_score\n    return total / len(scores)\n  File \"report.py\", line 18, in <module>\n    print(average_score([]))\nZeroDivisionError: division by zero\n",
    "exception_type": "ZeroDivisionError",
    "message": " division by zero",
    "fingerprint": "83bc4e389b744153",
    "severity": "medium",
    "frames": [
      {
        "file": "report.py",
        "function": "average_score",
        "line": 12,
        "column": null,
        "raw": "File \"report.py\", line 12, in average_score"
      },
      {
        "file": "report.py",
        "function": "<module>",
        "line": 18,
        "column": null,
        "raw": "File \"report.py\", line 18, in <module>"
      }
    ],
    "exercise": {
      "what_happened": "The program divided a number by zero, because the list of scores was empty and len([]) is 0.",
      "where": "report.py, line 12, inside average_score — the expression total / len(scores).",
      "why": "The function assumed the list would never be empty. An empty list is a valid edge case that the code did not handle.",
      "fix_steps": [
        "Check for an empty list before dividing.",
        "Decide what an average of nothing means (0? None?) and document it."
      ],
      "before_code": "def average_score(scores):\n    total = sum(scores)\n    return total / len(scores)  # crashes when scores == []",
      "after_code": "def average_score(scores):\n    if not scores:\n        return None  # or 0.0 — decide and document the contract\n    return sum(scores) / len(scores)",
      "concept": "edge-case",
      "prevention": "Test functions with empty inputs. 'Empty list' is one of the most common real-world edge cases."
    },
    "hints": [
      "What is len([])?",
      "Guard the division with an emptiness check.",
      "Return a defined value for the empty case instead of dividing."
    ],
    "baseline_analysis": {
      "summary": "ZeroDivisionError:  division by zero (category: runtime)",
      "what_happened": "Exception raised: ZeroDivisionError. ZeroDivisionError:  division by zero — the code ran but hit an invalid operation at that moment: division by zero, infinite recursion, or an operation the environment could not complete. Reported message:  division by zero",
      "where_it_happens": "report.py in average_score(), line 12 -> report.py in <module>(), line 18",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "Find the operation in the top frame and ask: which value would make this invalid right now?",
        "Print the operands just before the failing line.",
        "For recursion errors, count how deep the calls go and find the missing base case."
      ],
      "code_example": "# Illustrative: guard the operation, not the symptom\nif denominator == 0:\n    raise ValueError(\"denominator must not be zero\")\nresult = numerator / denominator",
      "concept_to_learn": "Syntax errors are caught before running; runtime errors happen during execution, when actual values meet actual operations. Only real inputs reveal them.",
      "how_to_prevent": [
        "Check values before using them (divide-by-zero, empty lists).",
        "Add base cases and depth limits to recursive functions.",
        "Test with extreme inputs: zero, empty, huge, negative."
      ],
      "hints": [
        "Find the operation in the top frame and ask: which value would make this invalid right now?",
        "Print the operands just before the failing line.",
        "For recursion errors, count how deep the calls go and find the missing base case."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "Find the operation in the top frame and ask: which value would make this invalid right now?",
        "Print the operands just before the failing line.",
        "For recursion errors, count how deep the calls go and find the missing base case."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "py-keyerror",
    "title": "KeyError from a missing dictionary key",
    "language": "python",
    "category": "validation",
    "log": "Traceback (most recent call last):\n  File \"profile.py\", line 8, in greeting\n    return f\"Hello, {user['email']}!\"\n  File \"profile.py\", line 14, in <module>\n    greeting({\"name\": \"Ada\"})\nKeyError: 'email'\n",
    "exception_type": "KeyError",
    "message": " 'email'",
    "fingerprint": "69831c546c0f0012",
    "severity": "medium",
    "frames": [
      {
        "file": "profile.py",
        "function": "greeting",
        "line": 8,
        "column": null,
        "raw": "File \"profile.py\", line 8, in greeting"
      },
      {
        "file": "profile.py",
        "function": "<module>",
        "line": 14,
        "column": null,
        "raw": "File \"profile.py\", line 14, in <module>"
      }
    ],
    "exercise": {
      "what_happened": "The code looked up the key 'email' in a dictionary, but that dictionary only had a 'name' key.",
      "where": "profile.py, line 8, inside greeting — user['email'].",
      "why": "The dictionary came from somewhere (user input, an API) that did not guarantee an 'email' key. The code assumed it was there.",
      "fix_steps": [
        "Use user.get('email') and handle the missing case, or",
        "Validate the input earlier so missing keys are rejected with a clear message."
      ],
      "before_code": "def greeting(user):\n    return f\"Hello, {user['email']}!\"  # KeyError if 'email' missing",
      "after_code": "def greeting(user):\n    email = user.get(\"email\")\n    if not email:\n        raise ValueError(\"user is missing an 'email'\")\n    return f\"Hello, {email}!\"\n",
      "concept": "input-validation",
      "prevention": "Validate data at the boundary where it enters your program, so the rest of the code can trust its shape."
    },
    "hints": [
      "Which key is missing? The error tells you: 'email'.",
      "dict.get() returns None instead of raising.",
      "Or validate the dictionary before using it."
    ],
    "baseline_analysis": {
      "summary": "KeyError:  'email' (category: validation)",
      "what_happened": "Exception raised: KeyError. KeyError:  'email' — a value failed a check: wrong format, missing key, out-of-range index, or an assertion that no longer holds. Reported message:  'email'",
      "where_it_happens": "profile.py in greeting(), line 8 -> profile.py in <module>(), line 14",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "The error names the key, index, or format that failed — find where that value comes from.",
        "Log the actual input at the failure point; inputs are rarely what we assume.",
        "Ask: should this have been rejected earlier, at the boundary, with a friendlier message?"
      ],
      "code_example": "# Illustrative: validate early, at the boundary\nif not isinstance(page, int) or page < 1:\n    page = 1  # or raise ValueError(f\"bad page: {page!r}\")",
      "concept_to_learn": "Never trust data from outside your program. Validate early, at the boundary, with clear error messages — then the rest of the code can assume well-formed data.",
      "how_to_prevent": [
        "Validate at system boundaries (forms, APIs, config).",
        "Fail fast with messages that name the offending field.",
        "Write tests for invalid inputs, not just valid ones."
      ],
      "hints": [
        "The error names the key, index, or format that failed — find where that value comes from.",
        "Log the actual input at the failure point; inputs are rarely what we assume.",
        "Ask: should this have been rejected earlier, at the boundary, with a friendlier message?"
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "The error names the key, index, or format that failed — find where that value comes from.",
        "Log the actual input at the failure point; inputs are rarely what we assume.",
        "Ask: should this have been rejected earlier, at the boundary, with a friendlier message?"
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "py-type-none",
    "title": "TypeError: unsupported operand None + int",
    "language": "python",
    "category": "type",
    "log": "Traceback (most recent call last):\n  File \"cart.py\", line 6, in total_price\n    return subtotal + shipping\n  File \"cart.py\", line 12, in <module>\n    print(total_price(19.99, None))\nTypeError: unsupported operand type(s) for +: 'float' and 'NoneType'\n",
    "exception_type": "TypeError",
    "message": " unsupported operand type(s) for +: 'float' and 'NoneType'",
    "fingerprint": "dc162a946d8ea42e",
    "severity": "medium",
    "frames": [
      {
        "file": "cart.py",
        "function": "total_price",
        "line": 6,
        "column": null,
        "raw": "File \"cart.py\", line 6, in total_price"
      },
      {
        "file": "cart.py",
        "function": "<module>",
        "line": 12,
        "column": null,
        "raw": "File \"cart.py\", line 12, in <module>"
      }
    ],
    "exercise": {
      "what_happened": "The program tried to add a number to None (nothing). shipping was never given a value.",
      "where": "cart.py, line 6, inside total_price — subtotal + shipping.",
      "why": "None means 'no value'. The caller passed None (or a lookup returned nothing) and the function assumed a number would arrive.",
      "fix_steps": [
        "Find where shipping comes from and why it is None.",
        "Give it a sensible default or reject None explicitly."
      ],
      "before_code": "def total_price(subtotal, shipping):\n    return subtotal + shipping  # crashes if shipping is None",
      "after_code": "def total_price(subtotal, shipping=0.0):\n    if shipping is None:\n        shipping = 0.0\n    return subtotal + shipping",
      "concept": "types-and-none",
      "prevention": "Use default arguments and type hints; decide what 'no value' means for every parameter."
    },
    "hints": [
      "What does NoneType mean?",
      "Check the call site: what was passed as shipping?",
      "A default value or an explicit None check fixes it."
    ],
    "baseline_analysis": {
      "summary": "TypeError:  unsupported operand type(s) for +: 'float' and 'NoneType' (category: type)",
      "what_happened": "Exception raised: TypeError. TypeError:  unsupported operand type(s) for +: 'float' and 'NoneType' — a value was used as the wrong kind of thing — often something that turned out to be empty (None/undefined/null) when the code expected data. Reported message:  unsupported operand type(s) for +: 'float' and 'NoneType'",
      "where_it_happens": "cart.py in total_price(), line 6 -> cart.py in <module>(), line 12",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "code_example": "# Illustrative: convert or validate at the boundary, once\nage = int(raw_age)              # raises loudly on \"abc\"\nif not isinstance(name, str):\n    name = str(name)            # normalize before using it",
      "concept_to_learn": "Every value has a type. Bugs happen when a value arrives as a different type than expected — especially 'nothing'. Guard at the boundary, then trust the type inside.",
      "how_to_prevent": [
        "Validate inputs at the edge of your program (API, user input).",
        "Use type hints / TypeScript and run a checker.",
        "Handle the empty case explicitly instead of assuming data."
      ],
      "hints": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "py-module-not-found",
    "title": "ModuleNotFoundError: package not installed",
    "language": "python",
    "category": "dependency",
    "log": "Traceback (most recent call last):\n  File \"app/main.py\", line 3, in <module>\n    import requests\nModuleNotFoundError: No module named 'requests'\n",
    "exception_type": "ModuleNotFoundError",
    "message": " No module named 'requests'",
    "fingerprint": "0626c108e3e871b0",
    "severity": "medium",
    "frames": [
      {
        "file": "app/main.py",
        "function": "<module>",
        "line": 3,
        "column": null,
        "raw": "File \"app/main.py\", line 3, in <module>"
      }
    ],
    "exercise": {
      "what_happened": "Python could not find the 'requests' package in the current environment, so the import failed before any code ran.",
      "where": "app/main.py, line 3 — the import statement itself.",
      "why": "The package is not installed in the environment being run (different machine, different virtualenv, or never installed).",
      "fix_steps": [
        "Install it: pip install requests.",
        "Make sure you installed into the environment you are running (check with pip show requests)."
      ],
      "before_code": "# app/main.py\nimport requests  # fails: not installed",
      "after_code": "# terminal\npip install requests\n\n# app/main.py — unchanged, now the import succeeds\nimport requests",
      "concept": "package-management",
      "prevention": "Keep a requirements.txt and install from it in every environment; use a virtualenv per project."
    },
    "hints": [
      "Read the error: which module is missing?",
      "Is it installed in THIS environment? pip show <name>.",
      "pip install <name>, then re-run."
    ],
    "baseline_analysis": {
      "summary": "ModuleNotFoundError:  No module named 'requests' (category: dependency)",
      "what_happened": "Exception raised: ModuleNotFoundError. ModuleNotFoundError:  No module named 'requests' — your program tried to load a package or module that is not installed (or not importable) in this environment. Reported message:  No module named 'requests'",
      "where_it_happens": "app/main.py in <module>(), line 3",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "Check the exact module name in the error for typos and capitalisation.",
        "Is the package installed in the environment you are running? Check with pip list / npm ls.",
        "If it is installed, check you are not shadowing it with a local file of the same name."
      ],
      "code_example": "# Illustrative: install into the environment you actually run\npython -m venv .venv\nsource .venv/bin/activate   # Windows: .venv\\Scripts\\activate\npip install -r requirements.txt",
      "concept_to_learn": "Dependencies live in per-project environments. 'It works on my machine' usually means the environments differ — lockfiles exist to keep them identical.",
      "how_to_prevent": [
        "Commit a lockfile (requirements.txt / package-lock.json) and install from it.",
        "Use a virtual environment per project.",
        "After pulling new code, re-install dependencies before debugging anything else."
      ],
      "hints": [
        "Check the exact module name in the error for typos and capitalisation.",
        "Is the package installed in the environment you are running? Check with pip list / npm ls.",
        "If it is installed, check you are not shadowing it with a local file of the same name."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "Check the exact module name in the error for typos and capitalisation.",
        "Is the package installed in the environment you are running? Check with pip list / npm ls.",
        "If it is installed, check you are not shadowing it with a local file of the same name."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "py-file-not-found",
    "title": "FileNotFoundError from a wrong path",
    "language": "python",
    "category": "configuration",
    "log": "Traceback (most recent call last):\n  File \"loader.py\", line 5, in load_config\n    with open(\"config/settings.json\") as f:\nFileNotFoundError: [Errno 2] No such file or directory: 'config/settings.json'\n",
    "exception_type": "FileNotFoundError",
    "message": " [Errno 2] No such file or directory: 'config/settings.json'",
    "fingerprint": "4aa941a1abd0dda5",
    "severity": "medium",
    "frames": [
      {
        "file": "loader.py",
        "function": "load_config",
        "line": 5,
        "column": null,
        "raw": "File \"loader.py\", line 5, in load_config"
      }
    ],
    "exercise": {
      "what_happened": "The program tried to open a file that does not exist at that path.",
      "where": "loader.py, line 5, inside load_config — the open() call.",
      "why": "Relative paths depend on the current working directory. Running from a different folder than expected breaks the path.",
      "fix_steps": [
        "Print the absolute path (os.path.abspath) to see where Python actually looked.",
        "Build paths relative to the script's location, or make the path configurable."
      ],
      "before_code": "with open(\"config/settings.json\") as f:\n    ...  # breaks when run from another directory",
      "after_code": "from pathlib import Path\n\nCONFIG_PATH = Path(__file__).parent / \"config\" / \"settings.json\"\nwith open(CONFIG_PATH) as f:\n    ...  # always relative to this file",
      "concept": "environment-configuration",
      "prevention": "Never depend on the current working directory for file locations; derive paths from __file__ or config."
    },
    "hints": [
      "From which directory was the program started?",
      "os.path.abspath('config/settings.json') shows the real path.",
      "Anchor paths to the script location."
    ],
    "baseline_analysis": {
      "summary": "FileNotFoundError:  [Errno 2] No such file or directory: 'config/settings.json' (category: configuration)",
      "what_happened": "Exception raised: FileNotFoundError. FileNotFoundError:  [Errno 2] No such file or directory: 'config/settings.json' — a setting your program needs is missing or wrong: a file path, an environment variable, a permission, or a port. Reported message:  [Errno 2] No such file or directory: 'config/settings.json'",
      "where_it_happens": "loader.py in load_config(), line 5",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "The error usually names the exact file, variable, or port that is missing — start there.",
        "Compare this machine's setup with one where it works (paths, permissions, env vars).",
        "Print or log the resolved config value at startup to see what the program actually read."
      ],
      "code_example": "# Illustrative: fail fast with a message that says what to do\napi_url = os.environ.get(\"API_URL\")\nif not api_url:\n    raise SystemExit(\"API_URL is not set — copy .env.example to .env\")",
      "concept_to_learn": "Programs read settings from their environment. The same code can behave differently on two machines if their environments differ — that is why config is explicit and checked.",
      "how_to_prevent": [
        "Keep a .env.example listing every required variable.",
        "Validate configuration at startup and fail with a helpful message instead of crashing mid-request.",
        "Never hardcode paths or secrets; read them from config."
      ],
      "hints": [
        "The error usually names the exact file, variable, or port that is missing — start there.",
        "Compare this machine's setup with one where it works (paths, permissions, env vars).",
        "Print or log the resolved config value at startup to see what the program actually read."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "The error usually names the exact file, variable, or port that is missing — start there.",
        "Compare this machine's setup with one where it works (paths, permissions, env vars).",
        "Print or log the resolved config value at startup to see what the program actually read."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "js-undefined-map",
    "title": "TypeError: cannot read 'map' of undefined",
    "language": "javascript",
    "category": "type",
    "log": "TypeError: Cannot read properties of undefined (reading 'map')\n    at buildChart (/home/dev/app/src/charts/render.ts:88:23)\n    at renderDashboard (/home/dev/app/src/charts/index.ts:12:5)\n",
    "exception_type": "TypeError",
    "message": "Cannot read properties of undefined (reading 'map')",
    "fingerprint": "2e4097150b36c18b",
    "severity": "medium",
    "frames": [
      {
        "file": "/home/dev/app/src/charts/render.ts",
        "function": "buildChart",
        "line": 88,
        "column": 23,
        "raw": "at buildChart (/home/dev/app/src/charts/render.ts:88:23)"
      },
      {
        "file": "/home/dev/app/src/charts/index.ts",
        "function": "renderDashboard",
        "line": 12,
        "column": 5,
        "raw": "at renderDashboard (/home/dev/app/src/charts/index.ts:12:5)"
      }
    ],
    "exercise": {
      "what_happened": "The code called .map(...) on something that was undefined — you cannot call methods on 'nothing'.",
      "where": "render.ts, line 88, inside buildChart — the .map() call.",
      "why": "The value before .map() was supposed to be an array but arrived as undefined — often because an API response was missing a field or a fetch had not completed.",
      "fix_steps": [
        "Find the expression before .map() and log it.",
        "Guard it: (items ?? []).map(...) or an explicit check.",
        "Fix the upstream source so the array is actually provided."
      ],
      "before_code": "function buildChart(data) {\n  return data.items.map(toPoint);  // crashes if items is undefined\n}",
      "after_code": "function buildChart(data) {\n  const items = data?.items ?? [];\n  return items.map(toPoint);\n}",
      "concept": "types-and-none",
      "prevention": "Validate API responses at the boundary; use optional chaining and defaults instead of assuming shape."
    },
    "hints": [
      "What is before the dot in 'undefined.map'? That is the missing value.",
      "Log that expression to see what arrived instead.",
      "Provide a default: ?? [] or an if-check."
    ],
    "baseline_analysis": {
      "summary": "TypeError: Cannot read properties of undefined (reading 'map') (category: type)",
      "what_happened": "Exception raised: TypeError. TypeError: Cannot read properties of undefined (reading 'map') — a value was used as the wrong kind of thing — often something that turned out to be empty (None/undefined/null) when the code expected data. Reported message: Cannot read properties of undefined (reading 'map')",
      "where_it_happens": "/home/dev/app/src/charts/render.ts in buildChart(), line 88 -> /home/dev/app/src/charts/index.ts in renderDashboard(), line 12",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "code_example": "# Illustrative: convert or validate at the boundary, once\nage = int(raw_age)              # raises loudly on \"abc\"\nif not isinstance(name, str):\n    name = str(name)            # normalize before using it",
      "concept_to_learn": "Every value has a type. Bugs happen when a value arrives as a different type than expected — especially 'nothing'. Guard at the boundary, then trust the type inside.",
      "how_to_prevent": [
        "Validate inputs at the edge of your program (API, user input).",
        "Use type hints / TypeScript and run a checker.",
        "Handle the empty case explicitly instead of assuming data."
      ],
      "hints": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "Find the variable named in the error and print its type and value just before the failing line.",
        "'Cannot read properties of undefined' means the thing before the dot is empty — check where it was supposed to be filled.",
        "Trace back: where should this value have been assigned? That assignment is the real bug location."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "js-econnrefused",
    "title": "ECONNREFUSED connecting to a database",
    "language": "javascript",
    "category": "other",
    "log": "Error: connect ECONNREFUSED 127.0.0.1:5432\n    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1494:16)\n",
    "exception_type": null,
    "message": null,
    "fingerprint": "85b9ed80bab98941",
    "severity": "medium",
    "frames": [
      {
        "file": "node:net",
        "function": "TCPConnectWrap.afterConnect [as oncomplete]",
        "line": 1494,
        "column": 16,
        "raw": "at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1494:16)"
      }
    ],
    "exercise": {
      "what_happened": "The program tried to open a TCP connection to 127.0.0.1 on port 5432 and nothing accepted it.",
      "where": "The Node.js net module — the connection attempt itself (no application frame, because the failure is at connect time).",
      "why": "Nothing is listening on that port: the database server is not running, or it uses a different port/host.",
      "fix_steps": [
        "Check the database server is running (e.g. pg_isready).",
        "Verify host and port in your connection string.",
        "If it runs in Docker, check port publishing and network."
      ],
      "before_code": "// .env\nDATABASE_URL=postgres://localhost:5432/app  // server not running",
      "after_code": "// terminal\npg_isready -h localhost -p 5432   # confirm the server answers\n\n# .env — point at a server that is actually up\nDATABASE_URL=postgres://localhost:5432/app",
      "concept": "client-server",
      "prevention": "Health-check dependencies at startup and fail fast with a clear message instead of a raw socket error."
    },
    "hints": [
      "What does ECONNREFUSED mean? Nothing is listening.",
      "Is the database server running on that port?",
      "Check the connection string's host and port."
    ],
    "baseline_analysis": {
      "summary": "Unknown error (category: other)",
      "what_happened": "Something went wrong that does not fit a common pattern. The exception type and message are your best clues.",
      "where_it_happens": "node:net in TCPConnectWrap.afterConnect [as oncomplete](), line 1494",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "Reproduce the error with the smallest input you can.",
        "Add a print/log line just before the top frame and inspect the values there.",
        "Search the exact exception message — someone has hit it before."
      ],
      "code_example": "# Illustrative: narrow the failure down before fixing\ntry:\n    risky()\nexcept Exception:\n    import traceback; traceback.print_exc()  # full chain, real cause",
      "concept_to_learn": "When the category is unclear, fall back to the scientific method: reproduce, form a hypothesis, test it with a log line or breakpoint, change one thing at a time.",
      "how_to_prevent": [
        "Add logging around unfamiliar code paths.",
        "Write a test that reproduces the error before fixing it.",
        "Read the exception type's documentation — it is authoritative."
      ],
      "hints": [
        "Reproduce the error with the smallest input you can.",
        "Add a print/log line just before the top frame and inspect the values there.",
        "Search the exact exception message — someone has hit it before."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "Reproduce the error with the smallest input you can.",
        "Add a print/log line just before the top frame and inspect the values there.",
        "Search the exact exception message — someone has hit it before."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  },
  {
    "id": "js-syntax-error",
    "title": "SyntaxError: unexpected token",
    "language": "javascript",
    "category": "syntax",
    "log": "/home/dev/app/src/server.js:7\n  const greeting = \"hello;\n                       ^\n\nSyntaxError: Invalid or unexpected token\n",
    "exception_type": "SyntaxError",
    "message": "Invalid or unexpected token",
    "fingerprint": "e28234f4bbdd7ca5",
    "severity": "medium",
    "frames": [
      {
        "file": "/home/dev/app/src/server.js",
        "function": null,
        "line": 7,
        "column": null,
        "raw": "/home/dev/app/src/server.js:7"
      }
    ],
    "exercise": {
      "what_happened": "The JavaScript engine could not parse the file: a string was opened with a quote but never closed.",
      "where": "server.js, line 7 — the caret points at the offending token.",
      "why": "A missing closing quote makes the parser treat the rest of the file as part of the string, until something breaks.",
      "fix_steps": [
        "Close the quote: const greeting = \"hello\";",
        "Let your editor/linter catch unbalanced quotes as you type."
      ],
      "before_code": "const greeting = \"hello;   // missing closing quote",
      "after_code": "const greeting = \"hello\";",
      "concept": "parsing",
      "prevention": "Use an editor with syntax highlighting and a linter; run the parser (node --check) before deploying."
    },
    "hints": [
      "Look at the caret position in the error.",
      "Which quote or bracket is unbalanced on that line?",
      "Close it, then re-run."
    ],
    "baseline_analysis": {
      "summary": "SyntaxError: Invalid or unexpected token (category: syntax)",
      "what_happened": "Exception raised: SyntaxError. SyntaxError: Invalid or unexpected token — the code could not be parsed: a bracket, quote, keyword, or indentation is wrong. The program never ran the offending line. Reported message: Invalid or unexpected token",
      "where_it_happens": "/home/dev/app/src/server.js, line 7",
      "why": [
        "This is a hypothesis based on the error pattern; confirm it against your code before acting."
      ],
      "how_to_fix": [
        "The error gives a line number — look at that line AND the line before it (unclosed brackets often report late).",
        "Check for missing/extra quotes, brackets, commas, and colons.",
        "Compare with a nearby line that works — syntax errors are often copy-paste drift."
      ],
      "code_example": "# Illustrative: a stray quote breaks parsing\n# greeting = \"hello   <- missing closing quote: SyntaxError on this line\ngreeting = \"hello\"    # balanced quotes parse fine",
      "concept_to_learn": "Computers read code as grammar. A single misplaced character breaks the whole file — which is why editors highlight syntax as you type.",
      "how_to_prevent": [
        "Let your editor/linter flag syntax before running.",
        "Keep indentation consistent (spaces vs tabs).",
        "When in doubt, run the parser on the smallest snippet."
      ],
      "hints": [
        "The error gives a line number — look at that line AND the line before it (unclosed brackets often report late).",
        "Check for missing/extra quotes, brackets, commas, and colons.",
        "Compare with a nearby line that works — syntax errors are often copy-paste drift."
      ],
      "root_causes": [],
      "evidence": [
        "Deterministic baseline analysis (AI unavailable or response invalid)."
      ],
      "recommendations": [
        "The error gives a line number — look at that line AND the line before it (unclosed brackets often report late).",
        "Check for missing/extra quotes, brackets, commas, and colons.",
        "Compare with a nearby line that works — syntax errors are often copy-paste drift."
      ],
      "source": "baseline",
      "mode": "beginner"
    }
  }
]

export const DEMO_FINGERPRINT_DEMO: {
  same_group: DemoFingerprintEntry[]
  different: DemoFingerprintEntry
} = {
  "same_group": [
    {
      "log": "Traceback (most recent call last):\n  File \"/home/ada/project/report.py\", line 12, in average_score\n    return total / len(scores)\nZeroDivisionError: division by zero\n",
      "fingerprint": "83bc4e389b744153",
      "exception_type": "ZeroDivisionError",
      "message": " division by zero"
    },
    {
      "log": "Traceback (most recent call last):\n  File \"C:\\Users\\bob\\code\\report.py\", line 15, in average_score\n    return total / len(scores)\nZeroDivisionError: division by zero\n",
      "fingerprint": "83bc4e389b744153",
      "exception_type": "ZeroDivisionError",
      "message": " division by zero"
    }
  ],
  "different": {
    "log": "Traceback (most recent call last):\n  File \"report.py\", line 12, in average_score\n    return total / len(scores)\nTypeError: unsupported operand type(s) for -: 'int' and 'NoneType'\n",
    "fingerprint": "aefeeb1c65f8dcfe",
    "exception_type": "TypeError",
    "message": " unsupported operand type(s) for -: 'int' and 'NoneType'"
  }
}

export const DEMO_NOTE =
  'Demo mode: all analyses on this page were pre-generated by the real Traceback ' +
  'pipeline (deterministic baseline — no AI server) and are shown exactly as the ' +
  'application produces them. Nothing you type here is sent anywhere.'
