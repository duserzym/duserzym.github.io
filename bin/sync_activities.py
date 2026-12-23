#!/usr/bin/env python3
"""Rebuild the public summary from a frozen baseline and intervals.icu FITs.

Only date-level totals and privacy-trimmed geometry leave this process. API
metadata, start instants and downloaded files are transient. No live credentials
are accepted in arguments or files; use INTERVALS_API_KEY in the environment.
"""

from __future__ import annotations

import argparse
import base64
import copy
import gzip
import http.client
import io
import json
import math
import os
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import build_activity_summary as builder

ROOT = Path(__file__).resolve().parent.parent
SPORTS = ("run", "swim", "ride")
API_SPORTS = {
    "Run": "run", "TrailRun": "run", "VirtualRun": "run",
    "Swim": "swim", "OpenWaterSwim": "swim",
    "Ride": "ride", "VirtualRide": "ride", "MountainBikeRide": "ride",
    "GravelRide": "ride",
}
MAX_BYTES = 128 * 1024 * 1024


class SyncError(Exception):
    """An error whose message contains only a fixed, public-safe category."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Never forward the API Authorization header to another host.
        return None


class IntervalsClient:
    def __init__(self, key, *, opener=None, sleep=time.sleep):
        self._authorization = "Basic " + base64.b64encode(
            ("API_KEY:" + key).encode("utf-8")
        ).decode("ascii")
        self._open = opener or urllib.request.build_opener(NoRedirect()).open
        self._sleep = sleep
        self._requests = 0

    def _retry_delay(self, value, attempt):
        if value:
            try:
                seconds = float(value)
            except ValueError:
                try:
                    seconds = (parsedate_to_datetime(value) - datetime.now(timezone.utc)).total_seconds()
                except (TypeError, ValueError, OverflowError):
                    raise SyncError("rate limit") from None
            if not math.isfinite(seconds) or seconds > 900:
                raise SyncError("rate limit")
            return max(0, seconds)
        return 2 ** attempt

    def get(self, path):
        """Bounded, throttled retries. Never expose exceptions or response text."""
        for attempt in range(4):
            if self._requests >= 4900:
                raise SyncError("request budget")
            self._requests += 1
            # At most 2.5/s: below both 10/s and 2500 requests per 15 minutes.
            self._sleep(0.4)
            request = urllib.request.Request(
                "https://intervals.icu" + path,
                headers={"Authorization": self._authorization,
                         "User-Agent": "ActivitySummarySync/1.0",
                         "Accept": "application/json, application/octet-stream"},
            )
            delay = 2 ** attempt
            try:
                with self._open(request, timeout=45) as response:
                    data = response.read(MAX_BYTES + 1)
                    if len(data) > MAX_BYTES:
                        raise SyncError("response too large")
                    return data
            except urllib.error.HTTPError as error:
                status = error.code
                retry_after = error.headers.get("Retry-After") if error.headers else None
                error.close()
                if status in (401, 403):
                    raise SyncError("authentication") from None
                if status not in (408, 429, 500, 502, 503, 504):
                    raise SyncError("HTTP request") from None
                if status == 429:
                    delay = self._retry_delay(retry_after, attempt)
            except (OSError, urllib.error.URLError, http.client.HTTPException):
                pass
            if attempt == 3:
                raise SyncError("persistent network failure") from None
            self._sleep(delay)
        raise SyncError("network failure")

    def activities(self, oldest, newest):
        query = urllib.parse.urlencode({"oldest": oldest.isoformat(), "newest": newest.isoformat()})
        try:
            return json.loads(self.get("/api/v1/athlete/0/activities?" + query))
        except (ValueError, UnicodeError):
            raise SyncError("malformed activity list") from None

    def download(self, activity_id):
        return self.get("/api/v1/activity/" + urllib.parse.quote(activity_id, safe="") + "/file")


def validate_summary(summary):
    """Validate aggregates before comparing or publishing them."""
    try:
        if set(summary) != {"generated", "years", "totals", "daily", "routes", "privacy"}:
            raise ValueError
        date.fromisoformat(summary["generated"])
        if set(summary["daily"]) != set(SPORTS) or set(summary["totals"]["all"]) != set(SPORTS):
            raise ValueError
        for totals in summary["totals"].values():
            if set(totals) != set(SPORTS):
                raise ValueError
            for row in totals.values():
                if set(row) != {"distanceKm", "activities"}:
                    raise ValueError
                _validate_values(row)
        seen_days = set()
        for sport in SPORTS:
            for row in summary["daily"][sport]:
                if set(row) != {"date", "distanceKm", "activities"}:
                    raise ValueError
                day = date.fromisoformat(row["date"])
                if (sport, day) in seen_days:
                    raise ValueError
                seen_days.add((sport, day))
                _validate_values(row)
            if sum(row["activities"] for row in summary["daily"][sport]) != summary["totals"]["all"][sport]["activities"]:
                raise ValueError
        for route in summary["routes"]:
            if set(route) != {"sport", "year", "segments"} or route["sport"] not in {"run", "ride"}:
                raise ValueError
            for segment in route["segments"]:
                if len(segment) < 2:
                    raise ValueError
                for lon, lat in segment:
                    if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
                        raise ValueError
    except (KeyError, TypeError, ValueError, OverflowError):
        raise SyncError("invalid summary") from None


def _validate_values(row):
    if (type(row["activities"]) is not int or row["activities"] < 0
            or type(row["distanceKm"]) not in (int, float)
            or not math.isfinite(row["distanceKm"]) or row["distanceKm"] < 0):
        raise ValueError


def selected_activities(rows, cutoff, newest, counts):
    if not isinstance(rows, list):
        raise SyncError("malformed activity list")
    selected = []
    counts["listed"] = len(rows)
    for row in rows:
        if not isinstance(row, dict):
            raise SyncError("malformed activity list")
        if not row or str(row.get("source", "")).upper() == "STRAVA":
            counts["stubs"] += 1
            continue
        try:
            activity_id = row["id"]
            sport_type = row["type"]
            if not isinstance(activity_id, str) or not activity_id or not isinstance(sport_type, str):
                raise ValueError
            # The API local timestamp is a wall clock, even when suffixed Z.
            local = datetime.fromisoformat(row["start_date_local"].replace("Z", "+00:00"))
            local_day = local.date()
        except (KeyError, AttributeError, TypeError, ValueError):
            raise SyncError("malformed activity list") from None
        # Local days only bound downloads; FIT UTC dates decide ownership.
        if not cutoff - timedelta(days=1) <= local_day <= newest:
            counts["outside"] += 1
        elif sport_type not in API_SPORTS:
            counts["unsupported"] += 1
        else:
            selected.append((activity_id, local_day, API_SPORTS[sport_type]))
    # API ordering must not affect deduplication or the published bytes.
    return sorted(selected)


def read_fit(data, path, local_day):
    try:
        if data.startswith(b"\x1f\x8b"):
            with gzip.GzipFile(fileobj=io.BytesIO(data)) as zipped:
                data = zipped.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES or len(data) < 12 or data[8:12] != b".FIT":
            raise SyncError("unsupported activity file")
        path.write_bytes(data)
        # Suppress third-party warnings containing file paths or metadata.
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            activity = builder.parse_fit(str(path), activity_date=local_day)
        if activity is None:
            raise SyncError("unparseable supported activity")
        if (activity["sport"] not in SPORTS or activity.get("_start_time") is None
                or not math.isfinite(activity["distance_km"]) or activity["distance_km"] < 0):
            raise SyncError("unparseable supported activity")
        return activity
    except SyncError:
        raise
    except Exception:
        raise SyncError("unparseable supported activity") from None


def merge_summary(baseline, activities, generated):
    result = copy.deepcopy(baseline)
    daily = {sport: {r["date"]: r for r in result["daily"][sport]} for sport in SPORTS}
    # Transient start instants establish stable route order, never public fields.
    for activity in sorted(activities, key=lambda a: (a["date"], a["sport"], a["_start_time"])):
        sport, day = activity["sport"], activity["date"]
        year = str(activity["year"])
        if year not in result["totals"]:
            result["totals"][year] = builder.empty_totals()
        for totals in (result["totals"]["all"], result["totals"][year]):
            totals[sport]["activities"] += 1
            totals[sport]["distanceKm"] += activity["distance_km"]
        row = daily[sport].setdefault(day, {"date": day, "distanceKm": 0.0, "activities": 0})
        row["activities"] += 1
        row["distanceKm"] += activity["distance_km"]
        if activity["segments"]:
            result["routes"].append({"sport": sport, "year": activity["year"], "segments": activity["segments"]})
    result["years"] = sorted((int(year) for year in result["totals"] if year != "all"), reverse=True)
    for totals in result["totals"].values():
        for values in totals.values():
            values["distanceKm"] = round(values["distanceKm"], 1)
    result["daily"] = {sport: [daily[sport][day] for day in sorted(daily[sport])] for sport in SPORTS}
    for rows in result["daily"].values():
        for row in rows:
            row["distanceKm"] = round(row["distanceKm"], 1)
    result["generated"] = generated.isoformat()
    result["privacy"] = builder.privacy_description()
    return result


def atomic_write(path, summary):
    """Write on the same filesystem and clean the staging file even on failure."""
    staging = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         prefix=".activities-", suffix=".tmp", delete=False) as stream:
            staging = Path(stream.name)
            json.dump(summary, stream, separators=(",", ":"), allow_nan=False)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        staging.chmod(0o644)
        os.replace(staging, path)
    finally:
        if staging is not None:
            staging.unlink(missing_ok=True)


def sync(baseline_path, output_path, client, *, delay_days=3, now=None, allow_decrease=False):
    if delay_days < 0:
        raise SyncError("invalid delay")
    today = (now or datetime.now(timezone.utc)).astimezone(ZoneInfo("America/Chicago")).date()
    newest = today - timedelta(days=delay_days)
    frozen = json.loads(baseline_path.read_text(encoding="utf-8"))
    cutoff = date.fromisoformat(frozen["cutoff"])
    baseline = frozen["summary"]
    current = json.loads(output_path.read_text(encoding="utf-8"))
    validate_summary(baseline)
    validate_summary(current)
    if any(date.fromisoformat(row["date"]) > cutoff for rows in baseline["daily"].values() for row in rows):
        raise SyncError("invalid baseline cutoff")
    counts = dict.fromkeys(("listed", "stubs", "unsupported", "outside", "duplicates", "included", "changed"), 0)
    # Leave a day of margin before the UTC cutoff for local-date queries.
    # Fetch through the following midnight, then enforce local dates below.
    # This includes the entire newest day even if the API treats a bare newest
    # date as midnight rather than end-of-day.
    oldest = cutoff - timedelta(days=1)
    rows = client.activities(oldest, newest + timedelta(days=1)) if newest >= oldest else []
    selected = selected_activities(rows, cutoff, newest, counts)
    activities, seen = [], set()
    with tempfile.TemporaryDirectory(prefix="activity-sync-") as directory:
        path = Path(directory) / "activity.fit"
        for activity_id, local_day, expected_sport in selected:
            activity = read_fit(client.download(activity_id), path, local_day)
            if activity["sport"] != expected_sport:
                raise SyncError("activity sport mismatch")
            # Only FIT UTC start dates decide baseline/sync ownership. A sync
            # activity may add to a baseline row labelled with the cutoff day.
            if activity["_start_time"].astimezone(timezone.utc).date() <= cutoff:
                counts["outside"] += 1
                continue
            identity = (activity["sport"], activity["_start_time"])
            if identity in seen:
                counts["duplicates"] += 1
                continue
            seen.add(identity)
            activities.append(activity)
    counts["included"] = len(activities)
    result = merge_summary(baseline, activities, today)
    validate_summary(result)
    if not allow_decrease:
        for period, totals in current["totals"].items():
            for sport in SPORTS:
                if result["totals"].get(period, builder.empty_totals())[sport]["activities"] < totals[sport]["activities"]:
                    raise SyncError("published counts decreased")
    comparable = {key: value for key, value in current.items() if key != "generated"}
    if comparable != {key: value for key, value in result.items() if key != "generated"}:
        atomic_write(output_path, result)
        counts["changed"] = 1
    return counts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, default=ROOT / "bin/activities_baseline.json")
    parser.add_argument("--output", type=Path, default=ROOT / "assets/data/activities.json")
    parser.add_argument("--delay-days", type=int, default=3)
    parser.add_argument("--allow-decrease", action="store_true")
    args = parser.parse_args(argv)
    key = os.environ.get("INTERVALS_API_KEY")
    if not key:
        print("Sync skipped: INTERVALS_API_KEY is not set.")
        return 0
    try:
        counts = sync(args.baseline, args.output, IntervalsClient(key),
                      delay_days=args.delay_days, allow_decrease=args.allow_decrease)
    except SyncError as error:
        print(f"Sync failed: {error}; publication stopped (errors=1).")
        return 1
    except Exception:
        # Exceptions can contain URLs, paths, metadata or third-party messages.
        print("Sync failed; publication stopped (errors=1).")
        return 1
    print("Sync counts: " + ", ".join(f"{name}={count}" for name, count in counts.items()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
