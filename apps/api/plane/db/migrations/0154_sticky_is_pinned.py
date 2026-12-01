# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Pinned stickies stay at the top of the person's list. One new column, false for every existing sticky.

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0153_welcome_screen_views"),
    ]

    operations = [
        migrations.AddField(
            model_name="sticky",
            name="is_pinned",
            field=models.BooleanField(default=False),
        ),
    ]
