"""Backup of the database, for the sys admin (/sysadmin -> Backup).

One compressed file holds every collection: settings, categories, menu
items, accounts, the bill-number counter and bills. With ``?from=&to=``
(local days, YYYY-MM-DD) only the bills of that range are included; the
rest is always complete, so any backup can rebuild the menu and accounts.
Dates and ids are kept in MongoDB's extended JSON, so the file can be
loaded back exactly.

The file contains password data (hashes, and the viewable copies, which are
useless without PASSWORD_VIEW_KEY): keep it somewhere private.
"""

import gzip
import logging

from bson import json_util
from flask import Blueprint, Response, request

from server import db
from server.api import fail, handle_errors, roles_required
from server.roles import SYSADMIN
from server.timeutil import local_days, local_now, parse_day, utc_now

logger = logging.getLogger(__name__)

bp = Blueprint("backup", __name__, url_prefix="/api/backup")

FORMAT = "restaurant-pos-backup"
VERSION = 1


def _bill_range():
    """The bills filter and the file-name part for ``?from=&to=``; both
    empty means every bill. Raises ValueError for a bad or half range."""
    raw_from, raw_to = request.args.get("from"), request.args.get("to")
    if not raw_from and not raw_to:
        return {}, local_now().strftime("%Y-%m-%d"), None
    date_from = parse_day(raw_from, "from")
    date_to = parse_day(raw_to, "to")
    if date_from > date_to:
        raise ValueError("'from' must be on or before 'to'")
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
