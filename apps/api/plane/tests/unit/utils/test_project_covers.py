# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project cover photos by the theme of the name (plane.utils.project_covers, manage.py set_project_covers).

* the theme comes from words in the name, the company's CRM products first; anything else is "general";
* within a photo group the photos take turns in creation order;
* the command fills empty covers only (never one picked or uploaded in the app), --dry-run saves nothing,
  --replace-themed re-picks the ones it set; updated_at doesn't move.
"""

from datetime import timedelta
from io import StringIO
from types import SimpleNamespace
from uuid import uuid4

import pytest
from django.core.management import call_command
from django.utils import timezone

from plane.db.models import FileAsset, Project
from plane.utils.project_covers import COVER_GROUPS, assign_covers, cover_path, cover_theme


@pytest.mark.unit
@pytest.mark.parametrize(
    "name, group",
    [
        ("SuiteCRM - Custom Filter - 8", "crm"),
        ("Vtiger Extension - Website AI Agent", "crm"),  # the CRM product comes first
        ("SugarCRM upgrade", "crm"),
        ("Salesforce - Lightning", "cloud"),
        ("HubSpot sync", "crm"),
        ("Verbix Mobile App", "mobile"),
        ("mistral.ai", "ai"),
        ("Shopify store", "web"),
        ("ARC Server", "server"),
        ("Crmbridge API Integration", "integration"),  # "Crmbridge" isn't the word CRM
        ("Load Testing", "testing"),
        ("Internal Training", "team"),
        ("WowChat - Korea - Mr. Choi", "general"),
        ("", "general"),
    ],
)
def test_the_theme_comes_from_the_name(name, group):
    assert cover_theme(name)[1] == group


@pytest.mark.unit
def test_photos_take_turns_within_a_group_in_creation_order():
    start = timezone.now()
    crm = [SimpleNamespace(id=i, name=f"SuiteCRM job {i}", created_at=start + timedelta(minutes=i)) for i in range(11)]
    other = SimpleNamespace(id=99, name="Something else", created_at=start)
    covers = assign_covers(list(reversed(crm)) + [other])
    assert [covers[p.id] for p in crm] == [cover_path("crm", n) for n in [*range(1, 10), 1, 2]]
    assert covers[99] == cover_path("general", 1)
    assert set(COVER_GROUPS) >= {"crm", "general"}


def _project(workspace, user, name, **extra):
    return Project.objects.create(
        name=name, identifier=uuid4().hex[:6].upper(), workspace=workspace, created_by=user, **extra
    )


@pytest.mark.unit
@pytest.mark.django_db
class TestSetProjectCovers:
    def _run(self, *args):
        out = StringIO()
        call_command("set_project_covers", *args, stdout=out)
        return out.getvalue()

    def test_empty_covers_get_a_photo_and_others_are_kept(self, workspace, create_user):
        empty = _project(workspace, create_user, "ARC Server")
        picked = _project(workspace, create_user, "SuiteCRM portal", cover_image="https://example.com/mine.jpg")
        uploaded = _project(workspace, create_user, "Mobile App")
        asset = FileAsset.objects.create(
            asset="covers/x.jpg", workspace=workspace, project=uploaded, entity_type="PROJECT_COVER"
        )
        Project.objects.filter(pk=uploaded.pk).update(cover_image_asset=asset)
        before = Project.objects.get(pk=empty.pk).updated_at

        output = self._run()
        assert "1 projects get a cover; 2 keep the one they have." in output
        empty.refresh_from_db()
        assert empty.cover_image == cover_path("server", 1)
        assert empty.updated_at == before
        assert Project.objects.get(pk=picked.pk).cover_image == "https://example.com/mine.jpg"
        assert Project.objects.get(pk=uploaded.pk).cover_image in (None, "")

    def test_dry_run_saves_nothing(self, workspace, create_user):
        project = _project(workspace, create_user, "ARC Server")
        assert "Dry run: nothing saved." in self._run("--dry-run")
        project.refresh_from_db()
        assert not project.cover_image

    def test_replace_themed_repicks_only_the_photos_it_set(self, workspace, create_user):
        themed = _project(workspace, create_user, "ARC Server", cover_image=cover_path("general", 4))
        picked = _project(workspace, create_user, "Website", cover_image="https://example.com/mine.jpg")
        self._run()
        assert Project.objects.get(pk=themed.pk).cover_image == cover_path("general", 4)  # not empty: kept
        self._run("--replace-themed")
        assert Project.objects.get(pk=themed.pk).cover_image == cover_path("server", 1)
        assert Project.objects.get(pk=picked.pk).cover_image == "https://example.com/mine.jpg"

    def test_one_workspace_only(self, workspace, create_user):
        project = _project(workspace, create_user, "ARC Server")
        self._run("--workspace", "some-other-workspace")
        project.refresh_from_db()
        assert not project.cover_image


@pytest.mark.unit
@pytest.mark.django_db
class TestTheDataMigration:
    """db 0151 (fill_empty_covers / clear_theme_covers): what the deploy does once on production."""

    def _migration(self):
        import importlib

        return importlib.import_module("plane.db.migrations.0151_project_theme_covers")

    def test_it_fills_empty_covers_workspace_by_workspace(self, workspace, create_user):
        from django.apps import apps

        from plane.db.models import Workspace

        other = Workspace.objects.create(name="Other", owner=create_user, slug=f"other-{uuid4().hex[:6]}")
        here = _project(workspace, create_user, "ARC Server")
        there = _project(other, create_user, "MCP Server")
        picked = _project(workspace, create_user, "Server two", cover_image="https://example.com/mine.jpg")
        gone = _project(workspace, create_user, "Old server")
        gone.delete()
        before = Project.objects.get(pk=here.pk).updated_at

        self._migration().fill(apps, None)

        # each workspace's servers take turns on their own
        assert Project.objects.get(pk=here.pk).cover_image == cover_path("server", 1)
        assert Project.objects.get(pk=there.pk).cover_image == cover_path("server", 1)
        assert Project.objects.get(pk=here.pk).updated_at == before
        assert Project.objects.get(pk=picked.pk).cover_image == "https://example.com/mine.jpg"
        assert not Project.all_objects.get(pk=gone.pk).cover_image

    def test_rolling_it_back_clears_only_its_photos(self, workspace, create_user):
        from django.apps import apps

        themed = _project(workspace, create_user, "ARC Server")
        picked = _project(workspace, create_user, "Website", cover_image="https://example.com/mine.jpg")
        migration = self._migration()
        migration.fill(apps, None)
        migration.clear(apps, None)
        assert not Project.objects.get(pk=themed.pk).cover_image
        assert Project.objects.get(pk=picked.pk).cover_image == "https://example.com/mine.jpg"
