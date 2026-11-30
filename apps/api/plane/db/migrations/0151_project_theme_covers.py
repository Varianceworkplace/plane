# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Data only: every project without a cover gets the photo for the theme of its name (plane.utils.project_covers,
the photos are in the web app's public/covers). Covers picked or uploaded in the app stay. Rolling it back clears the
photos it set."""

from django.db import migrations


def fill(apps, schema_editor):
    from plane.utils.project_covers import fill_empty_covers

    fill_empty_covers(apps.get_model("db", "Project"))


def clear(apps, schema_editor):
    from plane.utils.project_covers import clear_theme_covers

    clear_theme_covers(apps.get_model("db", "Project"))


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0150_worklog_timesheet_no"),
    ]

    operations = [
        migrations.RunPython(fill, clear),
    ]
