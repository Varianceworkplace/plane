# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Gives projects a cover photo for the theme of their name (plane.utils.project_covers), once, for every project at a
time instead of uploading one by one. The data migration db 0151 does it once, when it's deployed; this command is
for running it again (after new projects were imported, say).

    python manage.py set_project_covers --dry-run          # what it would do: counts per theme, nothing saved
    python manage.py set_project_covers                    # projects without a cover get one
    python manage.py set_project_covers --workspace vipl   # one workspace only
    python manage.py set_project_covers --replace-themed   # also re-pick covers this command set before

A cover someone picked or uploaded is never replaced. Only cover_image changes (not updated_at), so no list's
"recently updated" order moves.
"""

from collections import Counter

from django.core.management.base import BaseCommand
from django.db import transaction

from plane.db.models import Project
from plane.utils.project_covers import GENERAL, THEMES, assign_covers_by_workspace, cover_theme, is_theme_cover


class Command(BaseCommand):
    help = "Give projects without a cover a photo for the theme of their name"

    def add_arguments(self, parser):
        parser.add_argument(
            "--workspace", action="append", default=[], help="Workspace slug (repeatable; all by default)"
        )
        parser.add_argument("--dry-run", action="store_true", help="Only show what would change")
        parser.add_argument(
            "--replace-themed", action="store_true", help="Also re-pick covers this command set before (/covers/...)"
        )

    def handle(self, *args, **options):
        projects = Project.objects.filter(is_ticket_project=False)
        if options["workspace"]:
            projects = projects.filter(workspace__slug__in=options["workspace"])
        projects = list(
            projects.only("id", "name", "created_at", "workspace_id", "cover_image", "cover_image_asset_id")
        )

        def open_for_a_cover(project):
            if project.cover_image_asset_id:
                return False  # uploaded or picked in the app
            if not project.cover_image:
                return True
            return options["replace_themed"] and is_theme_cover(project.cover_image)

        todo = [project for project in projects if open_for_a_cover(project)]
        covers = assign_covers_by_workspace(todo)
        changed = [project for project in todo if project.cover_image != covers[project.id]]

        themes = Counter(cover_theme(project.name)[0] for project in changed)
        for theme in [name for name, _, _ in THEMES] + [GENERAL[0]]:
            if themes[theme]:
                self.stdout.write(f"  {theme:<36} {themes[theme]}")
        kept = len(projects) - len(todo)
        self.stdout.write(f"{len(changed)} projects get a cover; {kept} keep the one they have.")

        if options["dry_run"]:
            self.stdout.write("Dry run: nothing saved.")
            return
        for project in changed:
            project.cover_image = covers[project.id]
        with transaction.atomic():
            Project.objects.bulk_update(changed, ["cover_image"], batch_size=500)
        self.stdout.write(self.style.SUCCESS(f"Saved {len(changed)} covers."))
