"""Offline synthetic tests, collected by pytest or the standard unittest runner."""

import ast
import contextlib
import copy
import gzip
import importlib.util
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch
import urllib.error
from datetime import date, datetime, timedelta, timezone

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bin"))
import build_activity_summary as builder
import sync_activities as syncer

NOW = datetime(2026, 1, 10, 15, tzinfo=timezone.utc)
FIT = b"\x0e\x10\x00\x00\x00\x00\x00\x00.FIT\x00\x00"


def baseline():
    totals = builder.empty_totals()
    totals["run"] = {"distanceKm": 1.0, "activities": 1}
    return {
        "generated": "2026-01-01", "years": [2026],
        "totals": {"all": copy.deepcopy(totals), "2026": copy.deepcopy(totals)},
        "daily": {"run": [{"date": "2026-01-01", "distanceKm": 1.0, "activities": 1}],
                  "swim": [], "ride": []},
        "routes": [], "privacy": builder.privacy_description(),
    }


def listing(identifier="synthetic-entry", day="2026-01-02", sport="Run"):
    return {"id": identifier, "type": sport, "start_date_local": day + "T18:21:22",
            "name": "synthetic-private-name", "source": "COROS"}


def activity(sport="run", start=None, day="2026-01-02", distance=2.5):
    return {"sport": sport, "date": day, "year": int(day[:4]), "distance_km": distance,
            "_start_time": start or datetime(2026, 1, 3, 0, 21, 22, tzinfo=timezone.utc),
            "segments": [[[0.01, 0.01], [0.02, 0.01]]] if sport != "swim" else []}


class FakeClient:
    def __init__(self, rows=(), data=FIT):
        self.rows, self.data, self.downloaded, self.queries = list(rows), data, [], []

    def activities(self, oldest, newest):
        self.queries.append((oldest, newest))
        return copy.deepcopy(self.rows)

    def download(self, identifier):
        self.downloaded.append(identifier)
        return self.data[identifier] if isinstance(self.data, dict) else self.data


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.frozen = self.root / "baseline.json"
        self.output = self.root / "public.json"
        self.base = baseline()
        self.frozen.write_text(json.dumps({"cutoff": "2026-01-01", "summary": self.base}))
        self.output.write_text(json.dumps(self.base, indent=2))
        self.original = self.output.read_bytes()
        self.parsed = activity()
        self.paths = []

    def parser(self, path, *, activity_date):
        self.paths.append(Path(path))
        self.assertTrue(Path(path).exists())
        item = copy.deepcopy(self.parsed)
        item["date"], item["year"] = activity_date.isoformat(), activity_date.year
        return item

    def run_sync(self, client=None, **kwargs):
        with patch.object(builder, "parse_fit", side_effect=self.parser):
            return syncer.sync(self.frozen, self.output, client or FakeClient([listing()]),
                               now=kwargs.pop("now", NOW), **kwargs)

    def test_merge_retains_baseline_totals_and_schema(self):
        result = self.run_sync()
        output = json.loads(self.output.read_text())
        self.assertEqual(output["totals"]["all"]["run"], {"activities": 2, "distanceKm": 3.5})
        self.assertEqual(output["daily"]["run"][0], self.base["daily"]["run"][0])
        self.assertEqual(len(output["routes"]), 1)
        self.assertEqual(set(output), set(self.base))
        self.assertEqual(result["included"], 1)
        self.assertEqual(self.frozen.read_text(), json.dumps({"cutoff": "2026-01-01", "summary": self.base}))

    def test_query_margin_and_delay_are_inclusive_local_date_boundaries(self):
        rows = [listing("too-early", "2025-12-30"),
                listing("before", "2025-12-31"), listing("cutoff", "2026-01-01"),
                listing("first", "2026-01-02"), listing("last", "2026-01-07"),
                listing("delayed", "2026-01-08")]
        client = FakeClient(rows)
        starts = {"before": datetime(2026, 1, 1, tzinfo=timezone.utc),
                  "cutoff": datetime(2026, 1, 1, 23, tzinfo=timezone.utc),
                  "first": datetime(2026, 1, 2, 12, tzinfo=timezone.utc),
                  "last": datetime(2026, 1, 8, tzinfo=timezone.utc)}
        def parse(path, *, activity_date):
            return activity(start=starts[client.downloaded[-1]], day=activity_date.isoformat())
        with patch.object(builder, "parse_fit", side_effect=parse):
            counts = syncer.sync(self.frozen, self.output, client, now=NOW)
        self.assertEqual(client.queries, [(date(2025, 12, 31), date(2026, 1, 8))])
        self.assertEqual(client.downloaded, ["before", "cutoff", "first", "last"])
        self.assertEqual(counts["outside"], 4)
        self.assertEqual(counts["included"], 2)

    def test_utc_ownership_across_offsets_has_no_loss_or_double_count(self):
        for offset in (-6, 14):
            with self.subTest(offset=offset):
                self.output.write_bytes(self.original)
                local_zone = timezone(timedelta(hours=offset))
                starts = {"baseline": datetime(2026, 1, 1, 23, 30, tzinfo=timezone.utc),
                          "sync": datetime(2026, 1, 2, 0, 30, tzinfo=timezone.utc)}
                starts["sync-copy"] = starts["sync"]
                rows = [listing(identifier, start.astimezone(local_zone).date().isoformat())
                        for identifier, start in starts.items()]
                client = FakeClient(rows)
                def parse(path, *, activity_date):
                    return activity(start=starts[client.downloaded[-1]], day=activity_date.isoformat())
                with patch.object(builder, "parse_fit", side_effect=parse):
                    counts = syncer.sync(self.frozen, self.output, client, now=NOW)
                    published = self.output.read_bytes()
                    client.rows.reverse()
                    again = syncer.sync(self.frozen, self.output, client, now=NOW)
                self.assertEqual((counts["included"], counts["outside"], counts["duplicates"]), (1, 1, 1))
                self.assertEqual(again["changed"], 0)
                self.assertEqual(self.output.read_bytes(), published)
                result = json.loads(published)
                self.assertEqual(result["totals"]["all"]["run"], {"activities": 2, "distanceKm": 3.5})
                self.assertEqual(result["totals"]["2026"]["run"], result["totals"]["all"]["run"])
                if offset < 0:
                    self.assertEqual(result["daily"]["run"],
                                     [{"date": "2026-01-01", "activities": 2, "distanceKm": 3.5}])
                else:
                    self.assertEqual(result["daily"]["run"], self.base["daily"]["run"] +
                                     [{"date": "2026-01-02", "activities": 1, "distanceKm": 2.5}])

    def test_newest_local_day_equal_to_cutoff_still_syncs_later_utc_start(self):
        self.parsed = activity(start=datetime(2026, 1, 2, 0, 30, tzinfo=timezone.utc))
        client = FakeClient([listing(day="2026-01-01")])
        counts = self.run_sync(client, now=datetime(2026, 1, 4, 15, tzinfo=timezone.utc))
        self.assertEqual(client.queries, [(date(2025, 12, 31), date(2026, 1, 2))])
        self.assertEqual(counts["included"], 1)
        self.assertEqual(json.loads(self.output.read_text())["daily"]["run"],
                         [{"date": "2026-01-01", "activities": 2, "distanceKm": 3.5}])

    def test_no_query_when_newest_day_precedes_margin(self):
        client = FakeClient([listing()])
        counts = self.run_sync(client, now=datetime(2026, 1, 1, 15, tzinfo=timezone.utc))
        self.assertEqual(client.queries, [])
        self.assertEqual(client.downloaded, [])
        self.assertEqual(counts["included"], 0)
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_chicago_today_before_utc_midnight_boundary(self):
        client = FakeClient()
        self.run_sync(client, now=datetime(2026, 1, 11, 1, tzinfo=timezone.utc))
        self.assertEqual(client.queries[0][1], date(2026, 1, 8))

    def test_delay_override(self):
        client = FakeClient()
        self.run_sync(client, delay_days=0)
        self.assertEqual(client.queries[0][1], date(2026, 1, 11))

    def test_negative_delay_leaves_output_untouched(self):
        with self.assertRaises(syncer.SyncError):
            self.run_sync(delay_days=-1)
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_local_date_overrides_fit_utc_and_year(self):
        self.parsed = activity(start=datetime(2027, 1, 1, 1, tzinfo=timezone.utc))
        self.run_sync(FakeClient([listing(day="2026-12-31")]), now=datetime(2027, 1, 5, 15, tzinfo=timezone.utc))
        result = json.loads(self.output.read_text())
        self.assertEqual(result["daily"]["run"][-1]["date"], "2026-12-31")
        self.assertEqual(result["routes"][-1]["year"], 2026)

    def test_frozen_utc_day_is_not_reimported_under_a_later_local_day(self):
        self.parsed = activity(start=datetime(2026, 1, 1, 23, tzinfo=timezone.utc))
        counts = self.run_sync(FakeClient([listing(day="2026-01-02")]))
        self.assertEqual(counts["outside"], 1)
        self.assertEqual(counts["included"], 0)
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_duplicates_by_sport_and_fit_start(self):
        client = FakeClient([listing("upload-copy"), listing("api-copy")])
        counts = self.run_sync(client)
        self.assertEqual(counts["duplicates"], 1)
        self.assertEqual(counts["included"], 1)
        self.assertEqual(json.loads(self.output.read_text())["totals"]["all"]["run"]["activities"], 2)

    def test_same_start_different_sport_is_retained(self):
        client = FakeClient([listing("a"), listing("b", sport="Swim")])
        def parse(path, *, activity_date):
            return activity(sport="run" if len(client.downloaded) == 1 else "swim")
        with patch.object(builder, "parse_fit", side_effect=parse):
            counts = syncer.sync(self.frozen, self.output, client, now=NOW)
        self.assertEqual(counts["included"], 2)

    def test_same_sport_different_start_is_retained(self):
        client = FakeClient([listing("a"), listing("b")])
        def parse(path, *, activity_date):
            return activity(start=datetime(2026, 1, 2, len(client.downloaded), tzinfo=timezone.utc))
        with patch.object(builder, "parse_fit", side_effect=parse):
            counts = syncer.sync(self.frozen, self.output, client, now=NOW)
        self.assertEqual(counts["included"], 2)

    def test_stubs_and_unsupported_sports_have_counts(self):
        client = FakeClient([{}, {"source": "STRAVA"}, listing("walk", sport="Walk"), listing()])
        counts = self.run_sync(client)
        self.assertEqual((counts["stubs"], counts["unsupported"], counts["included"]), (2, 1, 1))
        self.assertEqual(client.downloaded, ["synthetic-entry"])

    def test_malformed_lists_and_rows_leave_bytes_untouched(self):
        for rows in ({"error": "sensitive"}, [None], [{"id": "broken"}],
                     [dict(listing(), start_date_local="invalid")],
                     [dict(listing(), type=3)], [dict(listing(), id=None)]):
            with self.subTest(case=type(rows).__name__):
                client = FakeClient()
                client.rows = rows
                with self.assertRaises(syncer.SyncError):
                    self.run_sync(client)
                self.assertEqual(self.output.read_bytes(), self.original)

    def test_gzip_file(self):
        counts = self.run_sync(FakeClient([listing()], gzip.compress(FIT)))
        self.assertEqual(counts["included"], 1)

    def test_bad_supported_files_leave_bytes_untouched(self):
        for data in (b"<gpx/>", b"bad", b"\x1f\x8bbroken"):
            with self.assertRaises(syncer.SyncError):
                self.run_sync(FakeClient([listing()], data))
            self.assertEqual(self.output.read_bytes(), self.original)

    def test_parse_exception_and_none_leave_bytes_untouched(self):
        for result in (None, RuntimeError("sensitive-parser-metadata")):
            with patch.object(builder, "parse_fit", side_effect=result if isinstance(result, Exception) else None,
                              return_value=result):
                with self.assertRaises(syncer.SyncError):
                    syncer.sync(self.frozen, self.output, FakeClient([listing()]), now=NOW)
            self.assertEqual(self.output.read_bytes(), self.original)

    def test_wrong_sport_fails_safe(self):
        self.parsed["sport"] = "swim"
        with self.assertRaises(syncer.SyncError):
            self.run_sync()
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_missing_start_and_invalid_distances_fail_safe(self):
        for changes in ({"_start_time": None}, {"distance_km": float("nan")}, {"distance_km": -1}):
            self.parsed = dict(activity(), **changes)
            with self.assertRaises(syncer.SyncError):
                self.run_sync()
            self.assertEqual(self.output.read_bytes(), self.original)

    def test_downloads_removed_on_success_and_failure(self):
        self.run_sync()
        self.assertTrue(self.paths)
        self.assertTrue(all(not path.parent.exists() for path in self.paths))
        captured = []
        def broken(path, **kwargs):
            captured.append(Path(path))
            raise RuntimeError("synthetic-private-metadata")
        with patch.object(builder, "parse_fit", side_effect=broken):
            with self.assertRaises(syncer.SyncError):
                syncer.sync(self.frozen, self.output, FakeClient([listing()]), now=NOW)
        self.assertTrue(all(not path.parent.exists() for path in captured))

    def test_second_download_failure_does_not_publish_partial_results(self):
        client = FakeClient([listing("a"), listing("b")])
        def download(identifier):
            if identifier == "b":
                raise syncer.SyncError("network")
            return FIT
        client.download = download
        with self.assertRaises(syncer.SyncError):
            self.run_sync(client)
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_auth_and_persistent_network_failures_leave_output_untouched(self):
        for responses in ([urllib.error.HTTPError("https://invalid.example", 401, "sensitive", {}, None)],
                          [OSError("sensitive") for _ in range(4)]):
            queue = iter(responses)
            def opener(request, **kwargs):
                raise next(queue)
            client = syncer.IntervalsClient("synthetic-key", opener=opener, sleep=lambda _: None)
            with self.assertRaises(syncer.SyncError):
                self.run_sync(client)
            self.assertEqual(self.output.read_bytes(), self.original)

    def test_count_decrease_guard_and_override(self):
        self.run_sync()
        previous = self.output.read_bytes()
        with self.assertRaises(syncer.SyncError):
            self.run_sync(FakeClient())
        self.assertEqual(self.output.read_bytes(), previous)
        self.run_sync(FakeClient(), allow_decrease=True)
        self.assertEqual(json.loads(self.output.read_text())["totals"]["all"]["run"]["activities"], 1)

    def test_per_sport_decrease_even_if_overall_count_matches(self):
        self.run_sync()
        previous = self.output.read_bytes()
        self.parsed = activity(sport="ride")
        with self.assertRaises(syncer.SyncError):
            self.run_sync(FakeClient([listing(sport="Ride")]))
        self.assertEqual(self.output.read_bytes(), previous)

    def test_idempotence_ignores_generated_and_api_order(self):
        client = FakeClient([listing("b"), listing("a")])
        self.run_sync(client)
        previous = self.output.read_bytes()
        client.rows.reverse()
        counts = self.run_sync(client, now=datetime(2026, 1, 11, 15, tzinfo=timezone.utc))
        self.assertEqual(counts["changed"], 0)
        self.assertEqual(self.output.read_bytes(), previous)

    def test_pretrimmed_baseline_routes_are_never_trimmed_again(self):
        self.base["routes"] = [{"year": 2026, "sport": "run", "segments": [[[0.01, 0], [0.02, 0]]]}]
        self.frozen.write_text(json.dumps({"cutoff": "2026-01-01", "summary": self.base}))
        self.output.write_text(json.dumps(self.base))
        previous = self.output.read_bytes()
        with patch.object(builder, "trim_routes", side_effect=AssertionError("must not re-trim")):
            self.run_sync(FakeClient())
        self.assertEqual(self.output.read_bytes(), previous)

    def test_generated_only_preserves_original_formatting(self):
        self.run_sync(FakeClient())
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_summary_output_and_logs_exclude_private_metadata(self):
        with patch.dict(os.environ, {"INTERVALS_API_KEY": "synthetic-secret-value"}), \
             patch.object(syncer, "IntervalsClient", return_value=FakeClient([listing()])), \
             patch.object(builder, "parse_fit", side_effect=self.parser), \
             contextlib.redirect_stdout(io.StringIO()) as captured:
            status = syncer.main(["--baseline", str(self.frozen), "--output", str(self.output)])
        self.assertEqual(status, 0)
        text = self.output.read_text() + captured.getvalue()
        for marker in ("synthetic-secret-value", "synthetic-entry", "synthetic-private-name", "18:21:22", "00:21:22", "_start_time", str(self.root)):
            self.assertNotIn(marker, text)

    def test_errors_do_not_echo_exception_urls_metadata_or_credentials(self):
        sensitive = "synthetic-secret-value /activity/synthetic-entry/file 18:21:22 synthetic-private-name"
        with patch.dict(os.environ, {"INTERVALS_API_KEY": "synthetic-secret-value"}), \
             patch.object(syncer, "sync", side_effect=RuntimeError(sensitive)), \
             contextlib.redirect_stdout(io.StringIO()) as captured:
            status = syncer.main([])
        self.assertEqual(status, 1)
        self.assertEqual(captured.getvalue(), "Sync failed; publication stopped (errors=1).\n")

    def test_sync_errors_use_only_static_public_categories_and_main_prints_them(self):
        allowed = {"rate limit", "request budget", "response too large", "authentication",
                   "HTTP request", "persistent network failure", "network failure",
                   "malformed activity list", "invalid summary", "unsupported activity file",
                   "unparseable supported activity", "invalid delay", "invalid baseline cutoff",
                   "activity sport mismatch", "published counts decreased"}
        source = ast.parse((ROOT / "bin/sync_activities.py").read_text())
        constructors = [node for node in ast.walk(source) if isinstance(node, ast.Call)
                        and isinstance(node.func, ast.Name) and node.func.id == "SyncError"]
        self.assertTrue(constructors)
        for node in constructors:
            self.assertEqual(len(node.args), 1)
            self.assertEqual(node.keywords, [])
            self.assertIsInstance(node.args[0], ast.Constant)
            self.assertIn(node.args[0].value, allowed)
        for category in allowed:
            with self.subTest(category=category), \
                 patch.dict(os.environ, {"INTERVALS_API_KEY": "synthetic-secret-value"}), \
                 patch.object(syncer, "sync", side_effect=syncer.SyncError(category)), \
                 contextlib.redirect_stdout(io.StringIO()) as captured:
                self.assertEqual(syncer.main([]), 1)
                self.assertEqual(captured.getvalue(),
                                 f"Sync failed: {category}; publication stopped (errors=1).\n")

    def test_missing_secret_is_success_without_client(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(syncer, "IntervalsClient") as client, \
             contextlib.redirect_stdout(io.StringIO()) as captured:
            self.assertEqual(syncer.main([]), 0)
        client.assert_not_called()
        self.assertIn("not set", captured.getvalue())

    def test_atomic_replace_failure_preserves_bytes_and_cleans_staging(self):
        with patch.object(syncer.os, "replace", side_effect=OSError("synthetic failure")):
            with self.assertRaises(OSError):
                self.run_sync()
        self.assertEqual(self.output.read_bytes(), self.original)
        self.assertEqual(list(self.root.glob(".activities-*.tmp")), [])

    def test_baseline_newer_than_cutoff_rejected(self):
        self.frozen.write_text(json.dumps({"cutoff": "2025-12-31", "summary": self.base}))
        with self.assertRaises(syncer.SyncError):
            self.run_sync()
        self.assertEqual(self.output.read_bytes(), self.original)

    def test_invalid_current_summary_rejected(self):
        self.output.write_text('{"malformed":true}')
        previous = self.output.read_bytes()
        with self.assertRaises(syncer.SyncError):
            self.run_sync()
        self.assertEqual(self.output.read_bytes(), previous)


class HTTPTests(unittest.TestCase):
    def make_client(self, responses):
        self.calls, self.sleeps = [], []
        queue = iter(responses)
        def opener(request, **kwargs):
            self.calls.append(request)
            value = next(queue)
            if isinstance(value, Exception):
                raise value
            return io.BytesIO(value)
        return syncer.IntervalsClient("synthetic-key", opener=opener, sleep=self.sleeps.append)

    def error(self, status, headers=None):
        return urllib.error.HTTPError("https://invalid.example/activity/synthetic-entry/file", status,
                                      "synthetic-sensitive-message", headers or {}, io.BytesIO(b"secret-body"))

    def test_429_honors_retry_after(self):
        client = self.make_client([self.error(429, {"Retry-After": "7"}), b"[]"])
        self.assertEqual(client.activities(date(2026, 1, 1), date(2026, 1, 2)), [])
        self.assertEqual(self.sleeps, [0.4, 7, 0.4])

    def test_retry_after_http_date_and_malformed_value(self):
        client = self.make_client([])
        self.assertEqual(client._retry_delay("Sat, 01 Jan 2000 00:00:00 GMT", 0), 0)
        with self.assertRaises(syncer.SyncError):
            client._retry_delay("not-a-delay", 0)

    def test_excessive_retry_after_stops_without_early_retry(self):
        client = self.make_client([self.error(429, {"Retry-After": "2500"})])
        with self.assertRaises(syncer.SyncError):
            client.download("synthetic-entry")
        self.assertEqual(len(self.calls), 1)

    def test_auth_failure_never_retries(self):
        for status in (401, 403):
            client = self.make_client([self.error(status)])
            with self.assertRaises(syncer.SyncError) as caught:
                client.download("synthetic-entry")
            self.assertEqual(str(caught.exception), "authentication")
            self.assertEqual(len(self.calls), 1)

    def test_network_and_server_retries_are_bounded(self):
        for errors in ([OSError("sensitive") for _ in range(4)], [self.error(503) for _ in range(4)],
                       [self.error(429, {"Retry-After": "0"}) for _ in range(4)]):
            client = self.make_client(errors)
            with self.assertRaises(syncer.SyncError) as caught:
                client.download("synthetic-entry")
            self.assertEqual(str(caught.exception), "persistent network failure")
            self.assertEqual(len(self.calls), 4)

    def test_transient_network_failure_recovers(self):
        client = self.make_client([OSError("sensitive"), b"[]"])
        self.assertEqual(client.activities(date(2026, 1, 1), date(2026, 1, 2)), [])
        self.assertEqual(len(self.calls), 2)

    def test_malformed_json_list_response(self):
        client = self.make_client([b"not JSON"])
        with self.assertRaises(syncer.SyncError):
            client.activities(date(2026, 1, 1), date(2026, 1, 2))

    def test_generic_user_agent_basic_auth_and_escaped_id(self):
        client = self.make_client([b"data"])
        client.download("synthetic/id?other")
        request = self.calls[0]
        self.assertEqual(request.get_header("User-agent"), "ActivitySummarySync/1.0")
        self.assertEqual(request.get_header("Authorization"), "Basic QVBJX0tFWTpzeW50aGV0aWMta2V5")
        self.assertTrue(request.full_url.endswith("synthetic%2Fid%3Fother/file"))

    def test_redirect_is_refused(self):
        self.assertIsNone(syncer.NoRedirect().redirect_request(None, None, 302, "", {}, "https://invalid.example"))

    def test_client_budget(self):
        client = self.make_client([])
        client._requests = 4900
        with self.assertRaises(syncer.SyncError):
            client.download("synthetic-entry")
        self.assertEqual(self.calls, [])


class RouteTests(unittest.TestCase):
    def assert_hidden(self, segments, centers):
        # Independently sample every visible edge as well as its endpoints.
        for segment in segments:
            for first, last in zip(segment, segment[1:]):
                for step in range(101):
                    t = step / 100
                    point = [first[0] * (1 - t) + last[0] * t, first[1] * (1 - t) + last[1] * t]
                    for center in centers:
                        self.assertGreaterEqual(builder.distance_meters(point, center), 300)

    def test_radius_clips_both_endpoints_between_sparse_vertices(self):
        original = [[[0, 0], [0.012, 0]]]
        visible = builder.trim_routes(original)
        self.assertEqual(len(visible), 1)
        self.assert_hidden(visible, (original[0][0], original[-1][-1]))
        self.assertLess(builder.distance_meters(visible[0][0], original[0][0]), 303)

    def test_loop_later_passing_start_splits_segments(self):
        original = [[[0, 0], [0.01, 0], [0.001, 0], [0.01, 0.01], [0.02, 0.01]]]
        visible = builder.trim_routes(original)
        self.assertEqual(len(visible), 2)
        self.assert_hidden(visible, (original[0][0], original[-1][-1]))

    def test_sparse_edge_crossing_start_circle_with_outside_vertices(self):
        original = [[[0, 0], [0.01, 0], [-0.01, 0], [-0.02, 0]]]
        visible = builder.trim_routes(original)
        self.assertEqual(len(visible), 2)
        self.assert_hidden(visible, (original[0][0], original[-1][-1]))

    def test_sparse_edge_crossing_end_circle_before_finishing(self):
        original = [[[0, 0], [0.02, 0], [-0.01, 0], [0.01, 0]]]
        visible = builder.trim_routes(original)
        self.assertGreaterEqual(len(visible), 3)
        self.assert_hidden(visible, (original[0][0], original[-1][-1]))

    def test_overlapping_circles_remove_everything(self):
        self.assertEqual(builder.trim_routes([[[0, 0], [0.001, 0]]]), [])

    def test_empty_routes_and_zero_length_edges(self):
        self.assertEqual(builder.trim_routes([]), [])
        self.assertEqual(builder.trim_routes([[[0, 0], [0, 0]]]), [])

    def test_rounding_cannot_leave_a_route_with_no_visible_length(self):
        self.assertEqual(builder.rounded_route_segments([[[0.01, 0], [0.01000001, 0]]]), [])

    def test_original_segment_gaps_are_preserved(self):
        original = [[[0, 0], [0.01, 0]], [[0.02, 0], [0.03, 0]]]
        visible = builder.trim_routes(original)
        self.assertEqual(len(visible), 2)
        self.assert_hidden(visible, (original[0][0], original[-1][-1]))

    def test_builder_uses_original_endpoints_even_if_jump_filter_drops_singleton(self):
        points = [(0, 0), (0.02, 0), (0.024, 0), (0.001, 0), (0.002, 0),
                  (0.03, 0), (0.034, 0)]
        visible = builder.route_segments(points)
        self.assertTrue(visible)
        self.assert_hidden(visible, (points[0], points[-1]))

    def test_full_resolution_trim_precedes_simplification_and_rechecks_shortcuts(self):
        points = [(0, 0), (0.002, 0), (0.004, 0), (0.004, 0.004),
                  (0, 0.004), (-0.004, 0.004), (-0.004, 0), (-0.01, 0)]
        before = []
        def aggressive(segment):
            before.append(segment)
            return [segment[1], segment[-2]]
        with patch.object(builder, "simplify_route", side_effect=aggressive):
            visible = builder.route_segments(points)
        self.assertTrue(before)
        self.assert_hidden(before, (points[0], points[-1]))
        self.assertGreaterEqual(len(visible), 2)
        self.assert_hidden(visible, (points[0], points[-1]))

    def test_existing_summary_migration_preserves_totals(self):
        summary = baseline()
        summary["routes"] = [{"year": 2026, "sport": "run", "segments": [[[0, 0], [0.001, 0]]]}]
        previous = copy.deepcopy(summary["totals"])
        for route in summary["routes"]:
            route["segments"] = builder.trim_routes(route["segments"])
        summary["routes"] = [route for route in summary["routes"] if route["segments"]]
        self.assertEqual(summary["routes"], [])
        self.assertEqual(summary["totals"], previous)


class BuilderTests(unittest.TestCase):
    def test_fit_parser_retains_private_start_only_in_memory_and_local_override(self):
        class Message:
            name = "session"
            def get_value(self, field, fallback=None):
                return {"sport": "running", "start_time": datetime(2027, 1, 1, 1), "total_distance": 2.5}.get(field, fallback)
        class Reader:
            def __init__(self, *args, **kwargs):
                pass
            def __enter__(self):
                return iter([Message()])
            def __exit__(self, *args):
                pass
        fake = types.SimpleNamespace(FitDataMessage=Message, FitReader=Reader, StandardUnitsDataProcessor=lambda: None)
        with patch.dict(sys.modules, {"fitdecode": fake}):
            result = builder.parse_fit("synthetic.fit", activity_date=date(2026, 12, 31))
            self.assertEqual(result["date"], "2026-12-31")
            self.assertEqual(result["year"], 2026)
            self.assertEqual(result["_start_time"].tzinfo, timezone.utc)
            self.assertEqual(builder.parse_fit("synthetic.fit")["date"], "2027-01-01")

    def test_original_builder_cli_aggregates_without_private_start(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "synthetic.fit").write_bytes(FIT)
            with patch.object(builder, "parse_fit", return_value=activity()):
                summary, files, included, errors = builder.build_summary(path, 1)
            self.assertEqual((files, included, errors), (1, 1, 0))
            self.assertNotIn("_start_time", json.dumps(summary))
            self.assertEqual(summary["totals"]["all"]["run"]["activities"], 1)

    @unittest.skipUnless(importlib.util.find_spec("fitdecode"), "fitdecode unavailable offline")
    def test_real_fit_library_rejects_corrupt_supported_file(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(syncer.SyncError):
                syncer.read_fit(FIT, Path(directory) / "synthetic.fit", date(2026, 1, 2))


class WorkflowTests(unittest.TestCase):
    def sync_steps(self):
        text = (ROOT / ".github/workflows/sync-activities.yml").read_text()
        return {block.splitlines()[0]: block for block in text.split("      - name: ")[1:]}

    def step_script(self, block):
        return "\n".join(line[10:] for line in block.split("        run: |\n", 1)[1].splitlines())

    def test_deploy_shell_accepts_dispatch_push_and_pull_request(self):
        text = (ROOT / ".github/workflows/deploy.yml").read_text()
        setup = text.split("    - name: Setup deploy options", 1)[1].split("      run: |\n", 1)[1].split("    - name:", 1)[0]
        setup = "\n".join(line[8:] for line in setup.splitlines() if not line.lstrip().startswith("git config"))
        for event, ref, head, expected, no_push in (("workflow_dispatch", "refs/heads/main", "", "main", False),
                                                 ("push", "refs/heads/main", "", "main", False),
                                                 ("pull_request", "refs/pull/17/merge", "synthetic-feature", "synthetic-feature", True)):
            with tempfile.TemporaryDirectory() as directory:
                output = Path(directory) / "outputs"
                environment = dict(os.environ, GITHUB_EVENT_NAME=event, GITHUB_REF=ref,
                                   GITHUB_HEAD_REF=head, GITHUB_OUTPUT=str(output))
                subprocess.run(["bash", "-euo", "pipefail", "-c", setup], env=environment, check=True, capture_output=True)
                values = dict(line.split("=", 1) for line in output.read_text().splitlines())
                self.assertEqual(values["SRC_BRANCH"], expected)
                self.assertEqual(values["DEPLOY_BRANCH"], "gh-pages")
                self.assertEqual("NO_PUSH" in values, no_push)
        self.assertIn("workflow_dispatch:", text)
        self.assertNotIn("yes |", text)

    def test_secret_check_outputs_presence_without_running_dependency_code(self):
        script = self.step_script(self.sync_steps()["Check sync credentials"])
        for key, expected in (("", "false"), ("synthetic-secret-value", "true")):
            with self.subTest(secret_set=bool(key)), tempfile.TemporaryDirectory() as directory:
                output = Path(directory) / "outputs"
                environment = dict(os.environ, INTERVALS_API_KEY=key, GITHUB_OUTPUT=str(output))
                result = subprocess.run(["bash", "-euo", "pipefail", "-c", "python() { exit 99; }\n" + script],
                                        env=environment, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0)
                self.assertEqual(output.read_text(), f"available={expected}\n")
                if key:
                    self.assertEqual(result.stdout, "")
                else:
                    self.assertIn("::notice::INTERVALS_API_KEY is not set", result.stdout)
                self.assertNotIn("synthetic-secret-value", result.stdout + result.stderr)

    def test_installation_has_no_secret_and_only_sync_executes_code_with_it(self):
        workflow = (ROOT / ".github/workflows/sync-activities.yml").read_text()
        steps = self.sync_steps()
        self.assertNotIn("env:", workflow.split("    steps:", 1)[0])
        self.assertEqual([name for name, block in steps.items() if "secrets.INTERVALS_API_KEY" in block],
                         ["Check sync credentials", "Sync public summary"])
        check, install, sync = (steps[name] for name in
                                ("Check sync credentials", "Install sync dependencies", "Sync public summary"))
        self.assertIn("id: credentials", check)
        # Only shell builtins can run in the secret-presence check.
        for line in self.step_script(check).splitlines():
            self.assertIn(line.strip().split()[0], {"if", "echo", "else", "fi"})
        self.assertNotIn("env:", install)
        self.assertNotIn("INTERVALS_API_KEY", install)
        self.assertIn("-m pip install", self.step_script(install))
        self.assertNotIn("-m pip", self.step_script(sync))
        self.assertIn("bin/sync_activities.py", self.step_script(sync))
        for block in (install, sync):
            self.assertIn("if: steps.credentials.outputs.available == 'true'", block)
        self.assertLess(list(steps).index("Check sync credentials"), list(steps).index("Install sync dependencies"))
        self.assertLess(list(steps).index("Install sync dependencies"), list(steps).index("Sync public summary"))

    def test_sync_workflow_shell_syntax(self):
        for name, block in self.sync_steps().items():
            if "        run: |\n" in block:
                with self.subTest(step=name):
                    subprocess.run(["bash", "-n"], input=self.step_script(block),
                                   text=True, capture_output=True, check=True)

    def test_workflow_guards_permissions_secret_and_staging(self):
        workflow = (ROOT / ".github/workflows/sync-activities.yml").read_text()
        self.assertIn("github.event.repository.default_branch", workflow)
        self.assertNotIn("pull_request:", workflow)
        self.assertEqual(workflow.count("secrets.INTERVALS_API_KEY"), 2)
        self.assertIn("actions: write", workflow)
        self.assertIn("contents: write", workflow)
        self.assertIn("--only -- assets/data/activities.json", workflow)
        self.assertNotIn("--force", workflow)
        self.assertIn("gh workflow run deploy.yml", workflow)
        self.assertNotIn("upload-artifact", workflow)
        self.assertNotIn("cache:", workflow)

    def test_baseline_excluded_from_site(self):
        config = (ROOT / "_config.yml").read_text().split("exclude:", 1)[1].split("keep_files:", 1)[0]
        self.assertIn("  - bin", config)


if __name__ == "__main__":
    unittest.main()
