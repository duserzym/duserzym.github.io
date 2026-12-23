"""Offline public-page invariants, independent of CDN scripts and browser drivers."""
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def head(path):
    return subprocess.check_output(['git', 'show', f'HEAD:{path}'], cwd=ROOT, text=True)


class Markup(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.identifiers = Counter()
        self.data = Counter()
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name == 'id':
                self.identifiers[value] += 1
            if name.startswith('data-'):
                self.data[(name, value)] += 1


class ActivitiesStaticTests(unittest.TestCase):
    def test_all_head_ids_and_data_attributes_remain_without_duplicate_ids(self):
        before = Markup(head('_pages/activities.md'))
        after = Markup((ROOT / '_pages/activities.md').read_text())
        self.assertFalse(before.identifiers - after.identifiers)
        self.assertFalse(before.data - after.data)
        self.assertTrue(all(count == 1 for count in after.identifiers.values()))

    def test_privacy_notice_and_existing_accessible_names_remain(self):
        before = head('_pages/activities.md')
        after = (ROOT / '_pages/activities.md').read_text()
        notice = re.search(r'<p class="activity-map-fallback">(.*?)</p>', before).group(1)
        self.assertIn(notice, after)
        for value in re.findall(r'aria-(?:label|labelledby)="([^"]+)"', before):
            self.assertIn(f'="{value}"', after)
        self.assertIn('class="activity-map-error" role="status" hidden', after)

    def test_theme_tokens_are_defined_and_dark_overrides_match_panel_tokens(self):
        css = (ROOT / '_sass/_personal.scss').read_text()
        light = css.split('.activity-dashboard {', 1)[1].split('.activity-dashboard[data-activity-theme="dark"] {', 1)[0]
        dark = css.split('.activity-dashboard[data-activity-theme="dark"] {', 1)[1].split('\n.activity-overview {', 1)[0]
        tokens = lambda block: set(re.findall(r'(--activity-[\w-]+)\s*:', block))
        light_tokens, dark_tokens = tokens(light), tokens(dark)
        self.assertTrue(dark_tokens)
        self.assertEqual(light_tokens, dark_tokens)
        references = set(re.findall(r'var\((--activity-[\w-]+)', css))
        self.assertLessEqual(references, tokens(css))

    def test_redesign_does_not_change_styles_on_other_pages(self):
        def outside_activity(text):
            text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
            rules = []
            for selector, body in re.findall(r'([^{}]+)\{([^{}]*)\}', text):
                if 'activity-' in selector or 'map-filter' in selector:
                    continue
                rules.append((' '.join(selector.split()), ' '.join(body.split())))
            return rules
        self.assertEqual(outside_activity(head('_sass/_personal.scss')),
                         outside_activity((ROOT / '_sass/_personal.scss').read_text()))

    def test_beacon_counts_paint_above_bodies_and_controls_remain_above_beacons(self):
        css = (ROOT / '_sass/_personal.scss').read_text()

        def rule(selector):
            return css.split(selector + ' {', 1)[1].split('}', 1)[0]

        beacons = rule('.activity-beacons')
        button = rule('.activity-dashboard .activity-beacon')
        label = rule('.activity-dashboard .activity-beacon-count')
        body = rule('.activity-beacon::before')
        self.assertIn('z-index: 1;', beacons)
        self.assertIn('z-index: 2;', label)
        self.assertIn('color: var(--activity-overview-count-fill)', label)
        self.assertIn('z-index: 1;', body)
        # Each button must let all labels paint above all badge bodies.
        for stacking_property in ['transform:', 'isolation:', 'z-index:']:
            self.assertNotIn(stacking_property, button)
        self.assertIn('z-index: 3;', rule('.activity-zoom-controls'))
        self.assertIn('z-index: 3;', rule('.activity-view-controls'))
        self.assertIn('z-index: 2;', rule('.activity-dashboard .activity-overview-attribution'))
        self.assertIn('pointer-events: none;', beacons)
        self.assertIn('pointer-events: auto;', button)
        leader = rule('.activity-beacon-leader')
        self.assertIn('height: 1px;', leader)
        self.assertIn('var(--activity-overview-run-stroke)', leader)
        self.assertIn('var(--activity-overview-ride-stroke)', rule('.activity-beacon-leader-ride'))
        self.assertIn('width: 4px;', rule('.activity-beacon-leader::before'))


    def test_no_endpoint_markers_or_private_paths_added(self):
        script = (ROOT / 'assets/js/activities.js').read_text()
        self.assertNotRegex(script, r'(?i)(?:start|end)(?:Marker|Beacon|Pin|Point)')
        for path in ['_pages/activities.md', 'assets/js/activities.js', '_sass/_personal.scss']:
            added = subprocess.check_output(['git', 'diff', '--unified=0', 'HEAD', '--', path], cwd=ROOT, text=True)
            added = '\n'.join(line[1:] for line in added.splitlines() if line.startswith('+') and not line.startswith('+++'))
            self.assertNotRegex(added, r'/(?:Users|home)/[^/\s]+')
        self.assertNotIn('mapElement.textContent =', script)
        for obsolete in ['createDiamondBeaconImage', 'boundLayerHandlers', 'activity-overview-symbols', 'styleimagemissing']:
            self.assertNotIn(obsolete, script)


if __name__ == '__main__':
    unittest.main()
