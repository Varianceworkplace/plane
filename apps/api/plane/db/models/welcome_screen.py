# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from django.db import models

from .base import BaseModel


class WelcomeScreenView(BaseModel):
    """The day each person last saw their workspace's welcome screen (Settings › Welcome screen). It plays once a day,
    the first time they open Variance Workplace that day, on whichever device; signing out and back in, or opening it
    somewhere else, the same day doesn't play it again (plane.app.views.workspace.welcome_screen). One row per person
    and workspace, moved on each day it plays."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="welcome_screen_views")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="welcome_screen_views")
    last_seen_on = models.DateField()

    class Meta:
        verbose_name = "Welcome screen view"
        verbose_name_plural = "Welcome screen views"
        db_table = "welcome_screen_views"
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "member"],
                condition=models.Q(deleted_at__isnull=True),
                name="welcome_screen_view_unique_member_when_deleted_at_null",
            ),
        ]

    def __str__(self):
        return f"{self.workspace_id} {self.member_id} {self.last_seen_on}"
