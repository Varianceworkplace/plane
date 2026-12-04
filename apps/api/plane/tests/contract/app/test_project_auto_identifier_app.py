# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A project created without a Project ID gets the workspace's next PRO number (plane.utils.project_identifier).

* no identifier (missing or blank): PRO<highest PRO number + 1>, counting deleted projects too, so none is reused;
* PRO1 in a workspace without PRO numbers;
* an identifier that is sent is still used as before.
"""

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Project


def _create(workspace, user, **extra):
    client = APIClient()
    client.force_authenticate(user=user)
    payload = {"name": extra.pop("name", "New one"), "project_lead": str(user.id), **extra}
    response = client.post(f"/api/workspaces/{workspace.slug}/projects/", payload, format="json")
    assert response.status_code == status.HTTP_201_CREATED, response.content
    return Project.objects.get(pk=response.json()["id"])


@pytest.mark.contract
def test_first_project_without_an_id_is_pro1(db, workspace, create_user):
    assert _create(workspace, create_user).identifier == "PRO1"


@pytest.mark.contract
def test_next_number_after_the_highest_including_deleted(db, workspace, create_user):
    Project.objects.create(name="Old", identifier="PRO41", workspace=workspace, created_by=create_user)
    Project.objects.create(name="Other", identifier="ACMEWEB", workspace=workspace, created_by=create_user)
    gone = Project.objects.create(name="Gone", identifier="PRO57", workspace=workspace, created_by=create_user)
    gone.deleted_at = timezone.now()
    gone.save(update_fields=["deleted_at"])
    assert _create(workspace, create_user, identifier="").identifier == "PRO58"
    assert _create(workspace, create_user, name="Another").identifier == "PRO59"


@pytest.mark.contract
def test_an_id_that_is_sent_is_used(db, workspace, create_user):
    assert _create(workspace, create_user, identifier="MYAPP").identifier == "MYAPP"
