# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Time entries get Workplace's "Hours Type": Regular Hours or Extra Hours (user's request, 4 Dec 2026). Every entry
# starts as Regular Hours. Entries brought over from Workplace as Extra Hours carried it as a last line of their note
# ("Hours type: Extra Hours", as Variance had no field for it); they become Extra Hours and the line leaves the note.
# Running it again changes nothing.

import re

from django.db import migrations, models

HOURS_TYPE_LINE = re.compile(r"\n?[ \t]*Hours type:[ \t]*Extra Hours[ \t]*$", re.IGNORECASE)


def move_extra_hours(apps, schema_editor):
    IssueWorkLog = apps.get_model("db", "IssueWorkLog")
    changed = []
    for worklog in IssueWorkLog._base_manager.filter(description__iregex=r"Hours type:\s*Extra Hours\s*$").only(
        "id", "description", "hours_type"
    ):
        worklog.hours_type = "extra"
        # the note keeps everything else; an entry whose note was only this line keeps it, so it isn't left empty
        note = HOURS_TYPE_LINE.sub("", worklog.description).rstrip()
        if note:
            worklog.description = note
        changed.append(worklog)
    IssueWorkLog._base_manager.bulk_update(changed, ["hours_type", "description"], batch_size=500)


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0160_unescape_workplace_descriptions"),
    ]

    operations = [
        migrations.AddField(
            model_name="issueworklog",
            name="hours_type",
            field=models.CharField(
                choices=[("regular", "Regular Hours"), ("extra", "Extra Hours")], default="regular", max_length=16
            ),
        ),
        migrations.RunPython(move_extra_hours, migrations.RunPython.noop),
    ]
