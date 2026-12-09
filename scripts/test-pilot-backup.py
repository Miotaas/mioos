import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("pilot-backup.py")


class PilotBackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        self.source.mkdir()
        (self.source / ".mioos-pilot").write_bytes(b"mioos-pilot-v1\n")
        self.target = self.root / "saved.db"
        self.restore = self.root / "restore"

    def run_tool(self, *args, ok=True):
        result = subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0 if ok else 1, result.stderr.decode())
        return result

    def test_roundtrip_preserves_committed_wal_and_private_modes(self):
        source = sqlite3.connect(self.source / "pilot.db")
        self.addCleanup(source.close)
        source.execute("PRAGMA journal_mode=WAL")
        source.execute("PRAGMA wal_autocheckpoint=0")
        source.execute("CREATE TABLE system_configs (key TEXT, value TEXT)")
        source.execute("INSERT INTO system_configs VALUES ('autonomy_paused', 'true')")
        source.execute("CREATE TABLE evidence (value TEXT)")
        source.execute("INSERT INTO evidence VALUES ('committed before snapshot')")
        source.commit()
        self.assertTrue((self.source / "pilot.db-wal").is_file())
        self.run_tool("backup", self.source, self.target)
        source.execute("INSERT INTO evidence VALUES ('after snapshot')")
        source.commit()
        self.run_tool("stage-restore", self.target, self.restore)
        with sqlite3.connect(self.restore / "pilot.db") as recovered:
            self.assertEqual(recovered.execute("SELECT value FROM evidence").fetchall(),
                             [("committed before snapshot",)])
        if os.name == "posix":
            self.assertEqual(self.target.stat().st_mode & 0o777, 0o600)
            self.assertEqual(self.restore.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.restore / ".mioos-pilot").read_bytes(), b"mioos-pilot-v1\n")

    def test_existing_targets_are_never_overwritten(self):
        self.target.write_bytes(b"leave intact")
        self.restore.mkdir()
        self.run_tool("backup", self.source, self.target, ok=False)
        self.run_tool("stage-restore", self.target, self.restore, ok=False)
        self.assertEqual(self.target.read_bytes(), b"leave intact")
        self.assertEqual(list(self.restore.iterdir()), [])

    def test_invalid_or_unpaused_database_does_not_publish(self):
        self.target.write_bytes(b"not sqlite")
        self.run_tool("stage-restore", self.target, self.restore, ok=False)
        self.assertFalse(self.restore.exists())
        with sqlite3.connect(self.source / "pilot.db") as db:
            db.execute("CREATE TABLE system_configs (key TEXT, value TEXT)")
            db.execute("INSERT INTO system_configs VALUES ('autonomy_paused', 'false')")
        self.target.unlink()
        self.run_tool("backup", self.source, self.target, ok=False)
        self.assertFalse(self.target.exists())

    def test_missing_pilot_marker_refuses_backup(self):
        (self.source / ".mioos-pilot").unlink()
        result = self.run_tool("backup", self.source, self.target, ok=False)
        self.assertIn(b"not a marked MioOS pilot", result.stderr)


if __name__ == "__main__":
    unittest.main()
