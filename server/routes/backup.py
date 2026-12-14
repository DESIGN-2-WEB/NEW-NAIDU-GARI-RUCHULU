"""Full backup of the database, for the sys admin (Management -> System).

One compressed file holds every collection: settings, categories, menu
items, accounts, bills and the bill-number counter. Dates and ids are kept
in MongoDB's extended JSON, so the file can be loaded back exactly.

The file contains password data (hashes, and the viewable copies, which are
useless without PASSWORD_VIEW_KEY): keep it somewhere private.
"""

import gzip
import logging

from bson import json_util
from flask import Blueprint, Response

from server import db
from server.api import handle_errors, roles_required
from server.roles import SYSADMIN
from server.timeutil import local_now, utc_now

logger = logging.getLogger(__name__)

bp = Blueprint("backup", __name__, url_prefix="/api/backup")

FORMAT = "restaurant-pos-backup"
VERSION = 1


@bp.get("")
@roles_required(SYSADMIN)
@handle_errors
def download_backup(user):
    collections = {name: list(getattr(db, attr).find({})) for attr, name in db._COLLECTIONS.items()}
    document = {
        "format": FORMAT,
        "version": VERSION,
        "exportedAt": utc_now(),
        "exportedBy": user.get("username", ""),
        "counts": {name: len(docs) for name, docs in collections.items()},
        "collections": collections,
    }
    body = gzip.compress(json_util.dumps(document, json_options=json_util.CANONICAL_JSON_OPTIONS).encode("utf-8"))
    day = local_now().strftime("%Y-%m-%d")
    logger.warning("Backup downloaded by %s (%s)", user.get("username"), document["counts"])
    return Response(
        body,
        mimetype="application/gzip",
        headers={
            "Content-Disposition": f'attachment; filename="backup-{day}.json.gz"',
            "Cache-Control": "no-store",
        },
    )
