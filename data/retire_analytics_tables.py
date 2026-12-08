"""Back up and retire pairwise tables after the asset-backed app is live."""

from __future__ import annotations

import argparse
import os
import subprocess
from datetime import UTC, datetime
from pathlib import Path

import psycopg
from dotenv import load_dotenv

from load_supabase import ASSET_BACKED_TABLES
from validate_analytics_runtime_assets import validate_runtime_assets

ROOT = Path(__file__).resolve().parent.parent
TABLES = sorted(ASSET_BACKED_TABLES)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Back up and truncate the five tables")
    parser.add_argument("--production-verified", action="store_true", help="Confirm the asset-backed production site was checked")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env.local")
    url = os.getenv("DATABASE_URL")
    if not url:
        raise SystemExit("DATABASE_URL is missing")

    failures = validate_runtime_assets()
    if failures:
        raise SystemExit("Analytics asset validation failed:\n" + "\n".join(failures))

    with psycopg.connect(url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_database_size(current_database())")
            before = cursor.fetchone()[0]
            counts = {}
            for table in TABLES:
                cursor.execute(f"SELECT count(*) FROM public.{table}")
                counts[table] = cursor.fetchone()[0]
    print(f"Database before: {before / 1024 / 1024:.1f} MiB; pairwise rows: {counts}")
    if not args.apply:
        print("Dry run only. Use --apply --production-verified after checking production.")
        return
    if not args.production_verified:
        raise SystemExit("Production must be verified before cleanup")

    backup_dir = ROOT / ".codex" / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    backup = backup_dir / f"pairwise-analytics-{stamp}.dump"
    subprocess.run(
        ["pg_dump", url, "--format=custom", "--no-owner", "--no-acl", *[f"--table=public.{table}" for table in TABLES], "--file", str(backup)],
        check=True,
    )
    if backup.stat().st_size < 1024:
        raise SystemExit("Backup is unexpectedly small; cleanup cancelled")
    print(f"Backup saved: {backup} ({backup.stat().st_size / 1024 / 1024:.1f} MiB)")

    with psycopg.connect(url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("TRUNCATE TABLE " + ", ".join(f"public.{table}" for table in TABLES))
        connection.commit()
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_database_size(current_database())")
            after = cursor.fetchone()[0]
    print(f"Database after: {after / 1024 / 1024:.1f} MiB")
    if after >= 450 * 1024 * 1024:
        raise SystemExit("Database remains above the 450 MiB target; inspect other tables")


if __name__ == "__main__":
    main()
