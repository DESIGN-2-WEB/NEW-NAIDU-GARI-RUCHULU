"""Backup and restore of the database, for the sys admin (/sysadmin -> Backup).

One compressed file holds every collection: settings, categories, menu
items, accounts, the bill-number counter and the bills of ``?from=&to=``
(local days, YYYY-MM-DD, at most 6 months). The rest is always complete,
so any backup can rebuild the menu and accounts.
Dates and ids are kept in MongoDB's extended JSON, so the file can be
loaded back exactly.

The file contains password data (hashes, and the viewable copies, which are
useless without PASSWORD_VIEW_KEY): keep it somewhere private.

POST /api/backup/restore loads such a file back; see server/restore.py for
what it adds, puts back and leaves alone (it never deletes anything).
"""

import gzip
import logging

from bson import json_util
from flask import Blueprint, Response, request

from server import db, settings
from server.api import fail, handle_errors, ok, roles_required
from server.restore import FORMAT, RestoreError, read_backup, restore
from server.roles import SYSADMIN
from server.timeutil import check_range, local_days, parse_day, to_iso, utc_now

logger = logging.getLogger(__name__)

bp = Blueprint("backup", __name__, url_prefix="/api/backup")

VERSION = 1


def _bill_range():
    """The bills filter and the file-name part for ``?from=&to=``. Raises
    ValueError for a missing, reversed or longer-than-6-months range."""
    date_from = parse_day(request.args.get("from"), "from")
    date_to = parse_day(request.args.get("to"), "to")
    check_range(date_from, date_to)
    start, end = local_days(date_from, date_to)
    span = {"from": date_from.isoformat(), "to": date_to.isoformat()}
    return {"createdAt": {"$gte": start, "$lt": end}}, f"{date_from}_to_{date_to}", span


@bp.get("")
@roles_required(SYSADMIN)
@handle_errors
def download_backup(user):
    try:
        bills_filter, name_part, span = _bill_range()
    except ValueError as exc:
        return fail(str(exc), 400)

    collections = {
        name: list(getattr(db, attr).find(bills_filter if name == "bills" else {}))
        for attr, name in db._COLLECTIONS.items()
    }
    document = {
        "format": FORMAT,
        "version": VERSION,
        "exportedAt": utc_now(),
        "exportedBy": user.get("username", ""),
        "billRange": span,
        "counts": {name: len(docs) for name, docs in collections.items()},
        "collections": collections,
    }
    body = gzip.compress(json_util.dumps(document, json_options=json_util.CANONICAL_JSON_OPTIONS).encode("utf-8"))
    logger.warning("Backup downloaded by %s (bills %s, %s)", user.get("username"), span or "all", document["counts"])
    return Response(
        body,
        mimetype="application/gzip",
        headers={
            "Content-Disposition": f'attachment; filename="backup-{name_part}.json.gz"',
            "Cache-Control": "no-store",
        },
    )


@bp.post("/restore")
@roles_required(SYSADMIN)
@handle_errors
def restore_backup(user):
    """Load an uploaded backup file (form field ``file``). Missing records
    come back; nothing that exists now is deleted."""
    upload = request.files.get("file")
    if upload is None:
        return fail("Choose a backup file to restore", 400)
    try:
        document = read_backup(upload.read())
    except RestoreError as exc:
        return fail(str(exc), 400)

    summary = restore(db.db, document)
    settings.forget_cache()
    logger.warning("Backup from %s restored by %s", document.get("exportedAt"), user.get("username"))
    return ok({"message": "Backup restored", "summary": summary, "exportedAt": to_iso(document.get("exportedAt"))})
