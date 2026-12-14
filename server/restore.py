"""Load a backup file (from /api/backup) back into the database.

A restore puts back what is missing and never deletes anything, so a
backup older than today's data cannot wipe out newer bills or changes:

    bills         added if missing (a bill never changes once saved)
    custom_items  put back as they were in the backup, missing ones added
    categories    put back as they were in the backup, missing ones added
    settings      put back as they were in the backup
    users         added if missing; existing accounts and their passwords
                  are left as they are. A sys admin account is never added:
                  there must only ever be one (a second one would block the
                  sys admin sign-in)
    counters      left alone: today's bill numbering carries on
    meta          left alone: start-up bookkeeping

A record that clashes with a different one already there (e.g. a menu item
re-created under the same name since the backup) is skipped and counted.
"""

import gzip
import io
import logging

from bson import json_util
from pymongo import InsertOne, ReplaceOne
from pymongo.database import Database
from pymongo.errors import BulkWriteError

from server.roles import SYSADMIN

logger = logging.getLogger(__name__)

FORMAT = "restaurant-pos-backup"
SUPPORTED_VERSIONS = {1}

ADD = "add"
REPLACE = "replace"
POLICY = {
    "bills": ADD,
    "custom_items": REPLACE,
    "categories": REPLACE,
    "settings": REPLACE,
    "users": ADD,
}

# A backup unpacks to far less than this; the cap stops a crafted file
# that expands enormously from exhausting the server's memory.
MAX_UNPACKED_BYTES = 200 * 1024 * 1024
# Records per write: small enough that one batch never nears the 10 s socket timeout.
BATCH = 200


class RestoreError(ValueError):
    """The file is not a backup this app can load."""


def read_backup(raw: bytes) -> dict:
    """The backup document in a .json.gz (or plain .json) file."""
    if raw[:2] == b"\x1f\x8b":
        with gzip.GzipFile(fileobj=io.BytesIO(raw)) as unpacked:
            raw = unpacked.read(MAX_UNPACKED_BYTES + 1)
        if len(raw) > MAX_UNPACKED_BYTES:
            raise RestoreError("The backup file is too large to load")
    try:
        document = json_util.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise RestoreError("This is not a backup file from this app") from exc

    if not isinstance(document, dict) or document.get("format") != FORMAT:
        raise RestoreError("This is not a backup file from this app")
    if document.get("version") not in SUPPORTED_VERSIONS:
        raise RestoreError("This backup was made by a different version of the app")
    if not isinstance(document.get("collections"), dict):
        raise RestoreError("The backup file is incomplete")
    return document


def _write(collection, operations) -> tuple[int, int]:
    """Run the writes in batches; returns (written, skipped as clashing)."""
    written = skipped = 0
    for start in range(0, len(operations), BATCH):
        batch = operations[start:start + BATCH]
        try:
            result = collection.bulk_write(batch, ordered=False)
            written += result.inserted_count + result.upserted_count + result.modified_count
        except BulkWriteError as exc:
            details = exc.details
            written += details.get("nInserted", 0) + details.get("nUpserted", 0) + details.get("nModified", 0)
            skipped += len(details.get("writeErrors", []))
    return written, skipped


def restore(database: Database, document: dict) -> dict:
    """Merge the backup into ``database``; returns per-collection counts."""
    summary = {}
    for name, mode in POLICY.items():
        docs = [d for d in document["collections"].get(name) or [] if isinstance(d, dict) and "_id" in d]
        if name == "users":
            docs = [d for d in docs if d.get("role") != SYSADMIN]
        if mode == ADD:
            operations = [InsertOne(d) for d in docs]
        else:
            operations = [ReplaceOne({"_id": d["_id"]}, d, upsert=True) for d in docs]
        written, skipped = _write(database[name], operations)
        # Inserting a record that is already there is a duplicate too: for
        # "add" that means "already present", not a clash. For "replace", a
        # record identical to the backup is matched but not rewritten.
        already = 0
        if mode == REPLACE:
            already = len(docs) - written - skipped
        elif skipped:
            ids = [d["_id"] for d in docs]
            present = sum(
                database[name].count_documents({"_id": {"$in": ids[i:i + BATCH]}})
                for i in range(0, len(ids), BATCH)
            )
            already = present - written
            skipped -= already
        summary[name] = {"inBackup": len(docs), "written": written, "alreadyThere": max(already, 0), "clashes": max(skipped, 0)}
    logger.warning("Backup restored: %s", summary)
    return summary
