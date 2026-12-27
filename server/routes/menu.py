"""Menu management: categories and menu items (single- and group-priced)."""

import json
import logging
import re

from bson.errors import InvalidId
from bson.objectid import ObjectId
from flask import Blueprint, request
from pymongo import UpdateOne

from server import db
from server.api import fail, handle_errors, ok, roles_required
from server.roles import ADMIN, CASHIER, ROLES
from server.timeutil import utc_now
from server.validation import MAX_NAME_CHARS, parse_price

logger = logging.getLogger(__name__)

bp = Blueprint("menu", __name__, url_prefix="/api")

# The category one-off items from the + button are filed under.
CUSTOM_CATEGORY = "custom"


def _exact_ci(value: str) -> dict:
    """Case-insensitive exact match, with the input escaped so it stays a literal."""
    return {"$regex": f"^{re.escape(value)}$", "$options": "i"}


def _category_match(name: str) -> dict:
    """Match a category name ignoring case and stray spaces around it (the
    older till did not always trim or lowercase what it stored)."""
    return {"$regex": rf"^\s*{re.escape(name.strip())}\s*$", "$options": "i"}


def _ensure_category(name: str, user: dict) -> None:
    """Keep the category list complete: an item's category must always be one
    the admin can see - and delete - in the category dialog."""
    db.categories.update_one(
        {"name": name},
        {"$setOnInsert": {
            "name": name,
            "position": _next_position(),
            "createdAt": utc_now(),
            "createdBy": user.get("email", "unknown"),
        }},
        upsert=True,
    )


def _image_url(item: dict) -> str | None:
    """An item's picture as something the browser can load: a web link, or a
    picture kept in the database (a data: image, or the older till's base64
    fields). Pictures are never files on the server's disk."""
    stored = item.get("image")
    if isinstance(stored, str) and stored.startswith(("http://", "https://", "data:")):
        return stored
    if item.get("image_base64"):
        mime = item.get("image_mime") or "image/jpeg"
        return "data:" + mime + ";base64," + item["image_base64"]
    return None


def _serialize(item: dict) -> dict:
    """The menu-item shape every portal reads."""
    prices = item.get("group_prices") if item.get("is_group") else None
    image_url = _image_url(item)
    return {
        "id": str(item["_id"]),
        "name": item.get("name", ""),
        "category": (item.get("category") or "other").strip().lower(),
        "isGroup": bool(item.get("is_group")),
        "price": item.get("price"),
        "prices": prices,
        "imageUrl": image_url,
    }


def _normalise_image(value) -> str | None:
    """A picture is stored as the link (or data: image) the admin entered."""
    return str(value or "").strip() or None


def _parse_group_prices(data) -> dict | None:
    """Read ``group_prices`` (a JSON object, or a JSON string from a form) as
    ``{size label: price}``; None when missing or invalid."""
    raw = data.get("group_prices")
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, ValueError):
            raw = None
    if isinstance(raw, dict) and raw:
        cleaned = {}
        for label, value in raw.items():
            label = str(label).strip()
            price = parse_price(value)
            if not label or len(label) > MAX_NAME_CHARS or not price:
                return None
            cleaned[label] = price
        return cleaned
    return None


def _price_fields(prices: dict) -> dict:
    """How an item with these sizes is stored: one size is an ordinary item
    at that price, two or more make a group item (as the Add item form does)."""
    if len(prices) == 1:
        return {"is_group": False, "price": next(iter(prices.values())), "group_prices": None}
    return {"is_group": True, "group_prices": prices, "price": None}


# --------------------------------------------------------------------------- items


@bp.get("/custom-items")
@roles_required(*ROLES)
@handle_errors
def list_items(user):
    """Menu items in their saved order: by position, then by name."""
    rows = db.custom_items.find({})
    ordered = sorted(
        rows,
        key=lambda i: (
            i.get("position") is None,
            i.get("position") if isinstance(i.get("position"), (int, float)) else 0,
            str(i.get("name", "")).lower(),
        ),
    )
    return ok({"items": [_serialize(i) for i in ordered]})


@bp.put("/custom-items-order")
@roles_required(ADMIN)
@handle_errors
def save_item_order(user):
    """Persist the menu card order chosen in Item view."""
    data = request.get_json(silent=True) or {}
    raw_ids = data.get("itemIds")
    if not isinstance(raw_ids, list) or not raw_ids:
        return fail("A non-empty list of itemIds is required", 400)

    seen: set[ObjectId] = set()
    object_ids: list[ObjectId] = []
    for raw in raw_ids:
        try:
            oid = ObjectId(str(raw))
        except (InvalidId, TypeError):
            return fail("Invalid item id in itemIds", 400)
        if oid not in seen:
            seen.add(oid)
            object_ids.append(oid)

    now = utc_now()
    ops = [
        UpdateOne({"_id": oid}, {"$set": {"position": idx, "updatedAt": now}})
        for idx, oid in enumerate(object_ids)
    ]
    if ops:
        db.custom_items.bulk_write(ops, ordered=False)
    logger.info("Menu item order saved (%d items) by %s", len(ops), user.get("email", "admin"))
    return ok({"message": "Menu order saved"})


@bp.post("/custom-items")
@roles_required(*ROLES)
@handle_errors
def create_item(user):
    """Add a menu item (form data; the picture, if any, is a link in image_url)."""
    form = request.form
    name = form.get("name", "").strip()
    if not name:
        return fail("Item name is required", 400)
    if len(name) > MAX_NAME_CHARS:
        return fail(f"Item name cannot be longer than {MAX_NAME_CHARS} characters", 400)

    if db.custom_items.find_one({"name": _exact_ci(name)}):
        return fail("An item with this name already exists", 400)

    # A cashier may only add one-off items (the + button): never to another
    # category of the menu, and without a picture.
    one_off = user.get("role") == CASHIER
    category = CUSTOM_CATEGORY if one_off else (form.get("category") or CUSTOM_CATEGORY).strip().lower()
    if len(category) > MAX_NAME_CHARS:
        return fail("Category name is too long", 400)
    item = {
        "name": name,
        "category": category,
        "image": None if one_off else _normalise_image(form.get("image_url")),
        "createdAt": utc_now(),
        "createdBy": str(user["_id"]),
    }

    if form.get("is_group") in ("1", "true", "True", "on"):
        prices = _parse_group_prices(form)
        if not prices:
            return fail("Valid group prices are required", 400)
        item.update(_price_fields(prices))
    else:
        price = parse_price(form.get("price", ""))
        if price is None:
            return fail("A valid price is required", 400)
        if price == 0:
            return fail("Price must be greater than zero", 400)
        item.update({"is_group": False, "price": price})

    item["_id"] = db.custom_items.insert_one(item).inserted_id
    _ensure_category(category, user)
    logger.info("Menu item added: %s (%s)", name, category)
    return ok({"message": "Menu item added", "item": _serialize(item)}, 201)


@bp.put("/custom-items/<path:name>")
@roles_required(ADMIN)
@handle_errors
def update_item(user, name):
    """Rename, reprice, recategorise or re-image an existing menu item."""
    existing = db.custom_items.find_one({"name": _exact_ci(name)})
    if not existing:
        return fail("Item not found", 404)

    data = request.get_json(silent=True) or {}
    updates: dict = {}

    new_name = str(data.get("name", "")).strip()
    if len(new_name) > MAX_NAME_CHARS or len(str(data.get("category") or "")) > MAX_NAME_CHARS:
        return fail(f"Names cannot be longer than {MAX_NAME_CHARS} characters", 400)
    if new_name and new_name != existing["name"]:
        # A case-only change ("chicken 65" -> "Chicken 65") is a rename of the
        # same item, not a clash with another one.
        clash = db.custom_items.find_one({"name": _exact_ci(new_name), "_id": {"$ne": existing["_id"]}})
        if clash:
            return fail("An item with this name already exists", 400)
        updates["name"] = new_name

    if data.get("category"):
        updates["category"] = str(data["category"]).strip().lower()

    if data.get("price") not in (None, ""):
        price = parse_price(data["price"])
        if price is None:
            return fail("A valid price is required", 400)
        if price == 0:
            return fail("Price must be greater than zero", 400)
        updates.update({"price": price, "is_group": False, "group_prices": None})

    if data.get("group_prices"):
        prices = _parse_group_prices(data)
        if not prices:
            return fail("Invalid group prices", 400)
        updates.update(_price_fields(prices))

    if "imageUrl" in data:
        updates["image"] = _normalise_image(data.get("imageUrl"))

    if not updates:
        return fail("Nothing to update", 400)

    updates["updatedAt"] = utc_now()
    db.custom_items.update_one({"_id": existing["_id"]}, {"$set": updates})
    if "category" in updates:
        _ensure_category(updates["category"], user)
    logger.info("Menu item updated: %s", existing["name"])

    return ok(
        {
            "message": "Menu item updated",
            "item": _serialize(db.custom_items.find_one({"_id": existing["_id"]})),
        }
    )


@bp.delete("/custom-items/<path:name>")
@roles_required(ADMIN)
@handle_errors
def delete_item(user, name):
    if db.custom_items.delete_one({"name": _exact_ci(name)}).deleted_count == 0:
        return fail("Item not found", 404)
    logger.info("Menu item deleted: %s", name)
    return ok({"message": "Menu item deleted"})


# ---------------------------------------------------------------------- categories


@bp.get("/categories")
@roles_required(*ROLES)
@handle_errors
def list_categories(user):
    """Categories in menu order: by their saved position, then by name (a
    category without a position goes after the ones that have one)."""
    rows = db.categories.find({}, {"_id": 0, "name": 1, "position": 1})
    ordered = sorted(rows, key=lambda c: (c.get("position") is None, c.get("position") or 0, c["name"]))
    return ok({"categories": [c["name"] for c in ordered]})


def _next_position() -> int:
    last = db.categories.find_one({"position": {"$type": "number"}}, sort=[("position", -1)])
    return int(last["position"]) + 1 if last else 1


@bp.post("/categories")
@roles_required(ADMIN)
@handle_errors
def create_category(user):
    name = str((request.get_json(silent=True) or {}).get("name", "")).strip().lower()
    if not name:
        return fail("Category name is required", 400)
    if len(name) > MAX_NAME_CHARS:
        return fail("Category name is too long", 400)
    if db.categories.find_one({"name": name}):
        return fail("Category already exists", 400)

    db.categories.insert_one({
        "name": name,
        "position": _next_position(),
        "createdAt": utc_now(),
        "createdBy": user.get("email", "unknown"),
    })
    logger.info("Category added: %s", name)
    return ok({"message": "Category added"}, 201)


@bp.put("/categories-order")
@roles_required(ADMIN)
@handle_errors
def save_category_order(user):
    """Persist the tab order chosen in Category view.

    ``names`` lists the categories first to last. A name that only menu items
    use gets its own category entry, as ``_ensure_category`` would give it;
    a name nothing uses is ignored rather than created.
    """
    data = request.get_json(silent=True) or {}
    raw_names = data.get("names")
    if not isinstance(raw_names, list) or not raw_names:
        return fail("A non-empty list of category names is required", 400)

    names: list[str] = []
    for raw in raw_names:
        name = str(raw or "").strip().lower()
        if not name:
            return fail("Invalid category name in names", 400)
        if name not in names:
            names.append(name)

    now = utc_now()
    saved = 0
    for position, name in enumerate(names, start=1):
        match = _category_match(name)
        updated = db.categories.update_many(
            {"name": match}, {"$set": {"position": position, "updatedAt": now}},
        )
        if updated.matched_count:
            saved += 1
        elif db.custom_items.find_one({"category": match}, {"_id": 1}):
            db.categories.insert_one({
                "name": name,
                "position": position,
                "createdAt": now,
                "createdBy": user.get("email", "unknown"),
            })
            saved += 1

    logger.info("Category order saved (%d categories) by %s", saved, user.get("email", "admin"))
    return ok({"message": "Category order saved"})


@bp.delete("/categories/<path:name>")
@roles_required(ADMIN)
@handle_errors
def delete_category(user, name):
    """Delete a category along with every menu item filed under it.

    A category can exist only on items (the menu lists every category an
    item uses), so it is deleted when either the category entry or any of
    its items exist.
    """
    match = _category_match(name)
    removed_category = db.categories.delete_many({"name": match}).deleted_count
    removed_items = db.custom_items.delete_many({"category": match}).deleted_count
    if not removed_category and not removed_items:
        return fail("Category not found", 404)

    logger.warning("Category deleted: %s (with %d menu items)", name, removed_items)
    return ok({"message": "Category deleted", "itemsDeleted": removed_items})
