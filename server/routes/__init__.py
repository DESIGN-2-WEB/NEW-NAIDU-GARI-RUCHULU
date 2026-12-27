"""Blueprint registration."""

from flask import Flask

from server.routes import auth, backup, bills, killswitch, menu, reports, system, users

BLUEPRINTS = (
    auth.bp,
    backup.bp,
    bills.bp,
    killswitch.bp,
    menu.bp,
    reports.bp,
    system.bp,
    users.bp,
)


def register_blueprints(app: Flask) -> None:
    for blueprint in BLUEPRINTS:
        app.register_blueprint(blueprint)
