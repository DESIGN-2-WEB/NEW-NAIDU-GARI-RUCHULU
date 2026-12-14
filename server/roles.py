"""Staff roles - the one place they are defined.

sysadmin  everything an admin can do, plus: admin accounts, viewing and
          resetting every password, and the full backup
admin     billing, analytics, the menu, deleting bills, restaurant details
          and cashier accounts
cashier   billing and adding one-off menu items
"""

SYSADMIN = "sysadmin"
ADMIN = "admin"
CASHIER = "cashier"
ROLES = (SYSADMIN, ADMIN, CASHIER)


def granted(roles) -> set[str]:
    """The roles a route open to ``roles`` actually admits: a sys admin may do
    whatever an admin may."""
    allowed = set(roles)
    if ADMIN in allowed:
        allowed.add(SYSADMIN)
    return allowed


def can_manage(actor_role: str, target_role: str) -> bool:
    """Whether an account with ``actor_role`` may add, delete or reset the
    password of an account with ``target_role``."""
    if actor_role == SYSADMIN:
        return target_role in ROLES
    if actor_role == ADMIN:
        return target_role == CASHIER
    return False
