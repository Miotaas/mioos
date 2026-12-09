#!/usr/bin/env python3
"""Snapshot a private MioOS SQLite pilot, or stage an isolated restore."""
import argparse
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile
import time

MARKER = b"mioos-pilot-v1\n"


def readonly(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Database must be an existing regular file, not a symlink.")
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)


def validate(db):
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("SQLite integrity check failed.")
    if db.execute("SELECT value FROM system_configs WHERE key='autonomy_paused'").fetchone() != ("true",):
        raise ValueError("Snapshot must contain an active pilot emergency stop.")


def snapshot(source, target):
    """Include committed WAL data, without replacing an existing backup."""
    deadline = time.monotonic() + 30

    def progress(_status, _remaining, _total):
        if time.monotonic() >= deadline:
            raise TimeoutError("SQLite backup did not complete within 30 seconds.")

    if target.exists() or target.is_symlink():
        raise FileExistsError("Destination already exists.")
    # Stage in a private directory on the same filesystem as the output.
    with tempfile.TemporaryDirectory(prefix=".mioos-check-", dir=target.parent) as tmp:
        working = Path(tmp) / "snapshot.db"
        with closing(readonly(source)) as src, closing(sqlite3.connect(working)) as dst:
            src.backup(dst, pages=128, progress=progress, sleep=0.1)
            if dst.execute("PRAGMA journal_mode=DELETE").fetchone() != ("delete",):
                raise ValueError("Snapshot requires a standalone SQLite file.")
            validate(dst)
        working.chmod(0o600)
        with working.open("rb") as result:
            os.fsync(result.fileno())
        # Publish only a complete, validated file; no-clobber even on a race.
        os.link(working, target)


def backup(data, target):
    marker = data / ".mioos-pilot"
    if marker.is_symlink() or not marker.is_file() or marker.read_bytes() != MARKER:
        raise ValueError("Source is not a marked MioOS pilot directory.")
    snapshot(data / "pilot.db", target)


def stage_restore(source, data):
    # The caller always gets a new directory; never touch a running pilot.
    data.mkdir(mode=0o700)
    try:
        snapshot(source, data / "pilot.db")
        fd = os.open(data / ".mioos-pilot", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as marker:
            marker.write(MARKER)
    except Exception:
        (data / ".mioos-pilot").unlink(missing_ok=True)
        (data / "pilot.db").unlink(missing_ok=True)
        data.rmdir()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="command", required=True)
    save = modes.add_parser("backup")
    save.add_argument("data_dir", type=Path)
    save.add_argument("destination_file", type=Path)
    restore = modes.add_parser("stage-restore")
    restore.add_argument("snapshot_file", type=Path)
    restore.add_argument("new_data_dir", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "backup":
            backup(args.data_dir, args.destination_file)
        else:
            stage_restore(args.snapshot_file, args.new_data_dir)
    except (OSError, sqlite3.Error, ValueError) as err:
        parser.exit(1, f"Pilot snapshot refused: {err}\n")
    print("Validated private pilot snapshot." if args.command == "backup" else
          "Validated restore staged in a new directory. No service was started.")


if __name__ == "__main__":
    main()
