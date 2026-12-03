#!/usr/bin/env python3
"""Dependency-free CLI for the HTML Daemon / Bonsai API (HTML, Quiz JSON v1, Attempts & Analytics)."""
import argparse
import getpass
import hashlib
import json
import os
import re
import stat
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

DEFAULT_URL = "https://app.mybonsai.space"
MAX_HTML_BYTES = 1048576
MAX_QUIZ_BYTES = 2 * 1024 * 1024
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)
ATTEMPT_ID_RE = re.compile(r"^att_[0-9a-f]{16,32}$")
QID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
TIER1_TYPES = {
    "mcq_single",
    "mcq_multi",
    "true_false",
    "fill_blank",
    "short_answer",
    "numeric",
    "matching",
    "ordering",
    "free_response",
}


def credentials_path() -> Path:
    xdg = os.environ.get("XDG_CONFIG_HOME")
    base = Path(xdg) if xdg else Path.home() / ".config"
    return base / "html-daemon" / "credentials.json"


def load_saved_credentials() -> dict:
    path = credentials_path()
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return {}


def save_credentials(api_key: str, base_url: str) -> Path:
    path = credentials_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(path.parent, stat.S_IRWXU)
    except OSError:
        pass
    payload = json.dumps({"apiKey": api_key, "baseUrl": base_url}, indent=2) + "\n"
    fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(payload)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return path


def resolve_api_key(explicit_key=None):
    if explicit_key:
        return explicit_key.strip()
    env_key = os.environ.get("HTML_DAEMON_API_KEY", "").strip()
    if env_key:
        return env_key
    saved = load_saved_credentials()
    return (saved.get("apiKey") or "").strip() or None


def request(base, method, path, data=None, headers=None, raw=False, api_key=None, workspace=None):
    req_headers = {"User-Agent": "HTMLDaemonClient/3.0", **(headers or {})}
    if api_key:
        req_headers["Authorization"] = f"Bearer {api_key}"
    if workspace:
        req_headers["X-Workspace-Id"] = workspace
    req = Request(base + path, data=data, headers=req_headers, method=method)
    with urlopen(req, timeout=30) as response:
        body = response.read()
        return body if raw else json.loads(body) if body else None


def html_file_bytes(path: Path):
    if path.suffix.lower() != ".html":
        raise ValueError("Choose a .html file.")
    if path.stat().st_size > MAX_HTML_BYTES:
        raise ValueError("HTML exceeds the 1 MiB limit.")
    data = path.read_bytes()
    text = data.decode("utf-8")
    if not text.strip() or "\0" in text:
        raise ValueError("HTML must be nonempty UTF-8 without NUL bytes.")
    return data, text


def json_file_data(path: Path):
    if path.stat().st_size > MAX_QUIZ_BYTES:
        raise ValueError("JSON file exceeds the 2 MiB limit.")
    raw = path.read_bytes().decode("utf-8")
    return json.loads(raw)


def validate_quiz_v1(obj) -> list:
    errors = []
    if not isinstance(obj, dict):
        return ["Quiz payload must be a JSON object."]
    if obj.get("schemaVersion", 1) != 1:
        errors.append("schemaVersion must be 1.")
    title = obj.get("title")
    if not isinstance(title, str) or not (1 <= len(title.strip()) <= 200):
        errors.append("title must be a non-empty string (1-200 chars).")
    items = obj.get("items")
    if not isinstance(items, list) or not (1 <= len(items) <= 200):
        errors.append("items must be a non-empty array (1-200 items).")
        return errors

    seen_ids = set()
    leaf_count = 0

    def check_question(q, loc):
        nonlocal leaf_count
        leaf_count += 1
        if not isinstance(q, dict):
            errors.append(f"{loc}: question must be an object.")
            return
        qid = q.get("id")
        if not isinstance(qid, str) or not QID_RE.fullmatch(qid):
            errors.append(f"{loc}.id: invalid question ID.")
        elif qid in seen_ids:
            errors.append(f"{loc}.id: duplicate id '{qid}'.")
        else:
            seen_ids.add(qid)
        qtype = q.get("type")
        if qtype not in TIER1_TYPES:
            errors.append(f"{loc}.type: unsupported type '{qtype}'.")
            return
        if not isinstance(q.get("prompt"), str) or not q["prompt"].strip():
            errors.append(f"{loc}.prompt: must be a non-empty string.")
        sol = q.get("solution")
        if not isinstance(sol, dict):
            errors.append(f"{loc}.solution: must be an object.")
            return

        if qtype == "mcq_single":
            opts = q.get("options") or []
            opt_ids = {o.get("id") for o in opts if isinstance(o, dict)}
            if len(opts) < 2 or sol.get("optionId") not in opt_ids:
                errors.append(f"{loc}: mcq_single requires >=2 options and valid solution.optionId.")
        elif qtype == "mcq_multi":
            opts = q.get("options") or []
            opt_ids = {o.get("id") for o in opts if isinstance(o, dict)}
            sol_ids = sol.get("optionIds") or []
            if len(opts) < 2 or not sol_ids or any(x not in opt_ids for x in sol_ids):
                errors.append(f"{loc}: mcq_multi requires >=2 options and valid solution.optionIds.")
        elif qtype == "true_false":
            if sol.get("answer") not in ("true", "false", "not_given"):
                errors.append(f"{loc}.solution.answer: must be true, false, or not_given.")
            if sol.get("answer") == "not_given" and not q.get("allowNotGiven"):
                errors.append(f"{loc}: not_given requires allowNotGiven: true.")
        elif qtype == "fill_blank":
            template = q.get("template") or ""
            blanks = q.get("blanks") or []
            answers = sol.get("answers") or {}
            if not blanks:
                errors.append(f"{loc}.blanks: requires at least one blank.")
            for b in blanks:
                bid = b.get("id") if isinstance(b, dict) else None
                if not bid or f"{{{{{bid}}}}}" not in template or bid not in answers:
                    errors.append(f"{loc}: blank '{bid}' must appear in template and solution.answers.")
        elif qtype == "numeric":
            if not isinstance(sol.get("value"), (int, float)):
                errors.append(f"{loc}.solution.value: must be a number.")
        elif qtype == "matching":
            left = q.get("left") or []
            right = q.get("right") or []
            r_ids = {r.get("id") for r in right if isinstance(r, dict)}
            pairs = sol.get("pairs") or {}
            if len(left) < 2 or len(right) < 2:
                errors.append(f"{loc}: matching requires >=2 left and right items.")
            for l in left:
                lid = l.get("id") if isinstance(l, dict) else None
                if pairs.get(lid) not in r_ids:
                    errors.append(f"{loc}: left item '{lid}' must map to a valid right id.")
        elif qtype == "ordering":
            o_items = q.get("items") or []
            o_ids = [i.get("id") for i in o_items if isinstance(i, dict)]
            if sorted(o_ids) != sorted(sol.get("correctOrder") or []):
                errors.append(f"{loc}: solution.correctOrder must permute items.")
        elif qtype == "free_response":
            if not sol.get("modelAnswer") or not sol.get("rubric"):
                errors.append(f"{loc}: free_response requires solution.modelAnswer and non-empty rubric.")

    for idx, item in enumerate(items):
        if isinstance(item, dict) and item.get("type") == "stimulus_group":
            gid = item.get("id")
            if not isinstance(gid, str) or not QID_RE.fullmatch(gid) or gid in seen_ids:
                errors.append(f"items[{idx}].id: invalid or duplicate stimulus_group id.")
            else:
                seen_ids.add(gid)
            sub = item.get("questions") or []
            if not isinstance(sub, list) or not sub:
                errors.append(f"items[{idx}].questions: requires >=1 child question.")
            for qidx, q in enumerate(sub):
                check_question(q, f"items[{idx}].questions[{qidx}]")
        else:
            check_question(item, f"items[{idx}]")

    if leaf_count < 1 or leaf_count > 200:
        errors.append(f"Total question count must be 1-200 (found {leaf_count}).")
    return errors


def verified(base, doc, data, api_key=None, workspace=None):
    expected = hashlib.sha256(data).hexdigest()
    actual = request(base, "GET", doc["downloadUrl"], raw=True, api_key=api_key, workspace=workspace)
    if doc["contentSha256"] != expected or hashlib.sha256(actual).hexdigest() != expected:
        raise ValueError(
            "Document was saved but verification failed. Inspect its current version before retrying."
        )
    return dict(doc, verified=True)


def main():
    saved = load_saved_credentials()
    default_base = os.environ.get("HTML_DAEMON_URL") or saved.get("baseUrl") or DEFAULT_URL

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=default_base)
    parser.add_argument("--api-key", default=None, help="Override Bearer hd_live_... API key")
    parser.add_argument("--workspace", default=os.environ.get("HTML_DAEMON_WORKSPACE_ID"))
    subs = parser.add_subparsers(dest="command", required=True)

    login = subs.add_parser("login", help="Save an hd_live_... API key to ~/.config/html-daemon/credentials.json (0600)")
    login.add_argument("--key", help="API key (omit to enter interactively via secure prompt)")

    vq = subs.add_parser("validate-quiz", help="Validate a local quiz-v1 JSON file")
    vq.add_argument("file", type=Path)

    uq = subs.add_parser("upload-quiz", help="Upload a structured quiz-v1 JSON file")
    uq.add_argument("file", type=Path)
    uq.add_argument("--title")
    uq.add_argument("--visibility", choices=["private", "unlisted", "workspace"])

    pq = subs.add_parser("patch-quiz", help="Apply surgical patch JSON to an existing quiz")
    pq.add_argument("id")
    pq.add_argument("patch_file", type=Path)
    pq.add_argument("--version", type=int, required=True)

    for cmd_name in ("upload-html", "upload"):
        up = subs.add_parser(cmd_name, help="Upload a standalone .html file")
        up.add_argument("file", type=Path)
        up.add_argument("--title")
        up.add_argument("--visibility", choices=["private", "unlisted", "workspace"])

    listing = subs.add_parser("list", help="List documents and quizzes")
    listing.add_argument("--search", default="")
    listing.add_argument("--kind", choices=["html", "quiz"])
    listing.add_argument("--subject")
    listing.add_argument("--cursor")
    listing.add_argument("--limit", type=int, default=25)

    get_p = subs.add_parser("get", help="Get document or quiz metadata")
    get_p.add_argument("id")
    get_p.add_argument("--quiz", action="store_true", help="Fetch full quiz JSON payload")

    download = subs.add_parser("download", help="Download exact stored bytes")
    download.add_argument("id")
    download.add_argument("output", type=Path)

    replace = subs.add_parser("replace", help="Replace HTML content")
    replace.add_argument("id")
    replace.add_argument("file", type=Path)
    replace.add_argument("--version", type=int, required=True)

    rename = subs.add_parser("rename", help="Update document metadata")
    rename.add_argument("id")
    rename.add_argument("--title")
    rename.add_argument("--filename")
    rename.add_argument("--visibility", choices=["private", "unlisted", "workspace"])
    rename.add_argument("--version", type=int, required=True)

    delete = subs.add_parser("delete", help="Delete a document or quiz")
    delete.add_argument("id")
    delete.add_argument("--version", type=int, required=True)

    att = subs.add_parser("attempts", help="List quiz attempts")
    att.add_argument("--document-id")
    att.add_argument("--status", choices=["in_progress", "submitted", "ai_draft", "graded", "returned"])
    att.add_argument("--limit", type=int, default=25)

    att_d = subs.add_parser("attempt-detail", help="Fetch details for one quiz attempt")
    att_d.add_argument("attempt_id")

    growth = subs.add_parser("growth", help="Fetch compact SQL study growth summary")
    growth.add_argument("--days", type=int, default=30)
    growth.add_argument("--subject")

    mistakes = subs.add_parser("mistakes", help="Fetch unresolved Mistake Bank questions")
    mistakes.add_argument("--topic")
    mistakes.add_argument("--subject")
    mistakes.add_argument("--document-id")
    mistakes.add_argument("--limit", type=int, default=25)

    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    parsed = urlparse(base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.query or parsed.fragment or parsed.path:
        parser.error("--base-url must be an HTTP(S) origin.")

    if args.command == "login":
        key = (args.key or args.api_key or getpass.getpass("HTML Daemon API key (hd_live_...): ")).strip()
        if not key.startswith("hd_live_"):
            raise ValueError("API key must start with 'hd_live_'.")
        # Verify key against /v1/workspace before persisting.
        ws = request(base, "GET", "/v1/workspace", api_key=key, workspace=args.workspace)
        saved_path = save_credentials(key, base)
        print(json.dumps({"savedTo": str(saved_path), "baseUrl": base, "workspace": ws}, indent=2))
        return

    if args.command == "validate-quiz":
        quiz_obj = json_file_data(args.file)
        errs = validate_quiz_v1(quiz_obj)
        result = {"valid": len(errs) == 0, "errors": errs}
        print(json.dumps(result, indent=2, ensure_ascii=False))
        if errs:
            sys.exit(1)
        return

    if hasattr(args, "version") and args.version < 1:
        parser.error("--version must be a positive integer.")
    if hasattr(args, "id") and not UUID_RE.fullmatch(args.id):
        parser.error("Provide a lowercase UUIDv4 document ID.")
    if hasattr(args, "attempt_id") and not ATTEMPT_ID_RE.fullmatch(args.attempt_id):
        parser.error("Provide a valid attempt ID (att_...).")

    api_key = resolve_api_key(args.api_key)
    ws_id = args.workspace
    headers = {"If-Match": f'"{args.version}"'} if hasattr(args, "version") else {}

    if args.command == "upload-quiz":
        quiz_obj = json_file_data(args.file)
        errs = validate_quiz_v1(quiz_obj)
        if errs:
            raise ValueError("Invalid quiz-v1 JSON: " + "; ".join(errs[:5]))
        payload = {"quiz": quiz_obj, "filename": args.file.name}
        if args.title:
            payload["title"] = args.title
        if args.visibility:
            payload["visibility"] = args.visibility
        result = request(
            base,
            "POST",
            "/v1/quizzes",
            json.dumps(payload).encode("utf-8"),
            {"Content-Type": "application/json"},
            api_key=api_key,
            workspace=ws_id,
        )
    elif args.command == "patch-quiz":
        patch_obj = json_file_data(args.patch_file)
        headers["Content-Type"] = "application/json"
        result = request(
            base,
            "PATCH",
            f"/v1/quizzes/{args.id}",
            json.dumps(patch_obj).encode("utf-8"),
            headers,
            api_key=api_key,
            workspace=ws_id,
        )
    elif args.command in ("upload-html", "upload"):
        data, text = html_file_bytes(args.file)
        payload = {
            "title": args.title or args.file.stem,
            "filename": args.file.name,
            "html": text,
        }
        if args.visibility:
            payload["visibility"] = args.visibility
        doc = request(
            base,
            "POST",
            "/v1/documents",
            json.dumps(payload).encode("utf-8"),
            {"Content-Type": "application/json"},
            api_key=api_key,
            workspace=ws_id,
        )
        print(json.dumps({"savedId": doc["id"], "version": doc["version"]}, ensure_ascii=False), file=sys.stderr)
        result = verified(base, doc, data, api_key=api_key, workspace=ws_id)
    elif args.command == "list":
        query = {"limit": args.limit, "search": args.search}
        if args.kind:
            query["kind"] = args.kind
        if args.subject:
            query["subject"] = args.subject
        if args.cursor:
            query["cursor"] = args.cursor
        result = request(base, "GET", "/v1/documents?" + urlencode(query), api_key=api_key, workspace=ws_id)
    elif args.command == "get":
        endpoint = f"/v1/quizzes/{args.id}" if args.quiz else f"/v1/documents/{args.id}"
        result = request(base, "GET", endpoint, api_key=api_key, workspace=ws_id)
    elif args.command == "download":
        data = request(base, "GET", f"/v1/documents/{args.id}/content", raw=True, api_key=api_key, workspace=ws_id)
        with args.output.open("xb") as output:
            output.write(data)
        result = {
            "path": str(args.output),
            "sizeBytes": len(data),
            "contentSha256": hashlib.sha256(data).hexdigest(),
        }
    elif args.command == "replace":
        data, _ = html_file_bytes(args.file)
        headers["Content-Type"] = "text/html; charset=utf-8"
        doc = request(
            base,
            "PUT",
            f"/v1/documents/{args.id}/content",
            data,
            headers,
            api_key=api_key,
            workspace=ws_id,
        )
        print(json.dumps({"savedId": doc["id"], "version": doc["version"]}), file=sys.stderr)
        result = verified(base, doc, data, api_key=api_key, workspace=ws_id)
    elif args.command == "rename":
        body = {
            k: v
            for k, v in [
                ("title", args.title),
                ("filename", args.filename),
                ("visibility", args.visibility),
            ]
            if v is not None
        }
        if not body:
            parser.error("Provide --title, --filename, or --visibility.")
        headers["Content-Type"] = "application/json"
        result = request(
            base,
            "PATCH",
            f"/v1/documents/{args.id}",
            json.dumps(body).encode("utf-8"),
            headers,
            api_key=api_key,
            workspace=ws_id,
        )
    elif args.command == "delete":
        request(base, "DELETE", f"/v1/documents/{args.id}", headers=headers, api_key=api_key, workspace=ws_id)
        result = {"id": args.id, "deleted": True}
    elif args.command == "attempts":
        query = {"limit": args.limit}
        if args.document_id:
            query["documentId"] = args.document_id
        if args.status:
            query["status"] = args.status
        result = request(base, "GET", "/v1/attempts?" + urlencode(query), api_key=api_key, workspace=ws_id)
    elif args.command == "attempt-detail":
        result = request(base, "GET", f"/v1/attempts/{args.attempt_id}", api_key=api_key, workspace=ws_id)
    elif args.command == "growth":
        query = {"days": args.days}
        if args.subject:
            query["subject"] = args.subject
        result = request(base, "GET", "/v1/analytics/growth?" + urlencode(query), api_key=api_key, workspace=ws_id)
    elif args.command == "mistakes":
        query = {"limit": args.limit}
        if args.topic:
            query["topic"] = args.topic
        if args.subject:
            query["subject"] = args.subject
        if args.document_id:
            query["documentId"] = args.document_id
        result = request(base, "GET", "/v1/analytics/mistakes?" + urlencode(query), api_key=api_key, workspace=ws_id)
    else:
        parser.error(f"Unknown command: {args.command}")

    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        print(
            "HTTP %s: %s" % (error.code, error.read().decode("utf-8", errors="replace")),
            file=sys.stderr,
        )
        sys.exit(1)
    except (ValueError, OSError, URLError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
