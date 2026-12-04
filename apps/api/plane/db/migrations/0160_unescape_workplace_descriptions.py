# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Task descriptions migrated from Workplace held their formatting as escaped text, so a task showed
# "Text<br /> <strong>Report</strong> - <a href=...>" literally (user's report, 4 Dec 2026). The escaped tag markers
# (&lt;strong&gt;, &lt;br /&gt;, &lt;a href="..."&gt;, ...) become real tags again; every other character stays as it
# is. The result goes through the app's own HTML sanitizer (plane.utils.content_validator), and the search text
# (description_stripped) follows. Only work items whose description has such markers change; running it again
# changes nothing.

import re

from django.db import migrations
from django.utils.html import strip_tags

TAGS = (
    "a|b|strong|i|em|u|s|strike|del|br|p|div|span|ul|ol|li|h[1-6]|blockquote|pre|code|hr|table|thead|tbody|tr|td|th"
    "|font|img|sub|sup|small|center|col|colgroup|tt|kbd|caption"
)
# an escaped tag: &lt;tag ...&gt; or &lt;/tag&gt;, its attributes written with plain quotes as Workplace stored them
ESCAPED_TAG = re.compile(rf"&lt;(/?(?:{TAGS})\b[^<>]*?)/?&gt;", re.IGNORECASE)
# the database search (PostgreSQL regex: \y is a word boundary there)
FIND = r"&lt;/?(" + TAGS + r")\y"


def unescape_tags(html):
    """The escaped tag markers in `html` as real tags (a self-closing one like <br /> as <br>)."""
    return ESCAPED_TAG.sub(lambda match: f"<{match.group(1).strip()}>", html)


def fix_descriptions(apps, schema_editor):
    from plane.utils.content_validator import validate_html_content

    Issue = apps.get_model("db", "Issue")
    changed = []
    for issue in Issue.objects.filter(description_html__iregex=FIND).only("id", "description_html").iterator():
        fixed = unescape_tags(issue.description_html)
        if fixed == issue.description_html:
            continue
        is_valid, _error, clean = validate_html_content(fixed)
        if not is_valid or clean is None:
            continue
        issue.description_html = clean
        issue.description_stripped = strip_tags(clean) or None
        changed.append(issue)
        if len(changed) >= 500:
            Issue.objects.bulk_update(changed, ["description_html", "description_stripped"])
            changed = []
    if changed:
        Issue.objects.bulk_update(changed, ["description_html", "description_stripped"])


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0159_workplace_task_statuses"),
    ]

    operations = [migrations.RunPython(fix_descriptions, migrations.RunPython.noop)]
