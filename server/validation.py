"""Request payload validation for bills and orders."""

import math

from server import settings

MAX_ITEMS_PER_BILL = 200
# Far above anything the restaurant sells; they stop a crafted request from
# storing an amount or a text that breaks Analytics, reports and backups.
MAX_PRICE = 1_000_000
MAX_QTY = 10_000
MAX_NAME_CHARS = 200
MAX_TABLE_CHARS = 40


def parse_price(value) -> float | None:
    """``value`` as a price, or None if it is not an ordinary number of 0 to
    MAX_PRICE. (JSON and float() accept NaN and Infinity, which pass a plain
    "below zero" check and then make every answer that holds them unreadable.)"""
    try:
        price = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return price if math.isfinite(price) and 0 <= price <= MAX_PRICE else None


def clean_items(raw) -> tuple[list | None, str]:
    """Normalize a cart into ``[{name, price, qty, category?}]`` or return an error message."""
    if not isinstance(raw, list):
        return None, "Items must be an array"
    if not raw:
        return None, "At least one item is required"
    if len(raw) > MAX_ITEMS_PER_BILL:
        return None, f"A bill cannot hold more than {MAX_ITEMS_PER_BILL} items"

    items = []
    for entry in raw:
        if not isinstance(entry, dict):
            return None, "Each item must be an object"
        name = str(entry.get("name", "")).strip()
        if not name:
            return None, "Every item needs a name"
        if len(name) > MAX_NAME_CHARS:
            return None, f"An item name cannot be longer than {MAX_NAME_CHARS} characters"
        price = parse_price(entry.get("price", 0))
        if price is None:
            return None, f"Price must be a number from 0 to {MAX_PRICE} for {name!r}"
        try:
            qty = int(entry.get("qty", 0))
        except (TypeError, ValueError, OverflowError):
            return None, f"Invalid quantity for {name!r}"
        if not 1 <= qty <= MAX_QTY:
            return None, f"Quantity must be from 1 to {MAX_QTY} for {name!r}"
        line = {"name": name, "price": price, "qty": qty}
        # The menu category the item came from, for earnings per category.
        category = str(entry.get("category") or "").strip().lower()[:60]
        if category:
            line["category"] = category
        items.append(line)
    return items, ""


def validate_bill(data: dict) -> tuple[dict | None, str]:
    """Validate and normalize an incoming bill.

    Returns ``(bill_fields, "")`` on success or ``(None, message)`` on failure.
    Totals are recomputed from the items so a tampered client cannot dictate
    the amount recorded in the books.
    """
    if not isinstance(data, dict):
        return None, "Invalid request format"

    items, error = clean_items(data.get("items"))
    if items is None:
        return None, error

    current = settings.get()
    payments = current.get("paymentMethods") or []
    order_types = current.get("orderTypes") or []
    if not payments or not order_types:
        return None, "Payment methods and order types are not set up (python -m server.settings)"

    # An empty choice means the preselected one: the first in each list.
    payment = str(data.get("payment", "")).strip() or payments[0]
    if payment not in payments:
        return None, f"Invalid payment method: {payment}"

    order_type = str(data.get("orderType", "")).strip() or order_types[0]
    if order_type not in order_types:
        return None, f"Invalid order type: {order_type}"

    try:
        discount = float(data.get("discount", 0) or 0)
    except (TypeError, ValueError):
        return None, "Invalid discount"
    if not 0 <= discount <= 100:
        return None, "Discount must be between 0 and 100"

    table_no = str(data.get("tableNo", "")).strip()
    if len(table_no) > MAX_TABLE_CHARS:
        return None, "Table number is too long"

    subtotal = round(sum(i["price"] * i["qty"] for i in items), 2)
    discount_amount = round(subtotal * discount / 100, 2)
    total = round(subtotal - discount_amount, 2)

    return {
        "items": items,
        "subtotal": subtotal,
        "discount": discount,
        "discountAmount": discount_amount,
        "total": total,
        "payment": payment,
        "orderType": order_type,
        "tableNo": table_no,
    }, ""
