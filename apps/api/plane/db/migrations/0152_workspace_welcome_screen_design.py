# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Schema only: the welcome screen design a workspace admin picks (Settings > Welcome screen). Existing workspaces
get "" (no welcome screen), so nothing changes until an admin picks one."""

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0151_project_theme_covers"),
    ]

    operations = [
        migrations.AddField(
            model_name="workspace",
            name="welcome_screen_design",
            field=models.CharField(
                blank=True,
                choices=[
                    ("sunrise", "Sunrise"),
                    ("aurora", "Aurora"),
                    ("golden-lake", "Golden Lake"),
                    ("city-morning", "City Morning"),
                ],
                default="",
                max_length=32,
            ),
        ),
    ]
