# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Only workspace admins change the workspace itself (plane/app/views/workspace/base.py, WorkSpaceViewSet).

PATCH was already admin-only; PUT (which replaces the whole workspace: name, slug, role-based access switch...) let
any member through. Both are admin-only now, in the view and in WorkSpaceBasePermission.
"""

from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import User, Workspace, WorkspaceMember


def _person(workspace, name, role):
    uid = uuid4().hex[:8]
    user = User.objects.create(email=f"{name}-{uid}@plane.so", username=f"{name}_{uid}", first_name=name)
    if role is not None:
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


@pytest.fixture
def setup(db, workspace, create_user):
    people = {
        "admin": create_user,  # the workspace fixture makes its creator an admin
        "member": _person(workspace, "member", 15),
        "guest": _person(workspace, "guest", 5),
        "outsider": _person(workspace, "outsider", None),
    }
    clients = {}
    for name, user in people.items():
        client = APIClient()
        client.force_authenticate(user=user)
        clients[name] = client
    return {"workspace": workspace, "clients": clients}


def _url(setup):
    return f"/api/workspaces/{setup['workspace'].slug}/"


def _fresh(setup):
    return Workspace.objects.get(pk=setup["workspace"].pk)


def _replacement(setup, **changes):
    return {"name": setup["workspace"].name, "slug": setup["workspace"].slug, **changes}


@pytest.mark.contract
class TestReplacingTheWorkspace:
    @pytest.mark.parametrize("who", ["member", "guest", "outsider"])
    def test_only_admins_replace_it(self, setup, who):
        response = setup["clients"][who].put(
            _url(setup), _replacement(setup, name="Taken over", is_rbac_enabled=True), format="json"
        )
        assert response.status_code == 403, response.content
        workspace = _fresh(setup)
        assert workspace.name == "Test Workspace"
        assert workspace.is_rbac_enabled is False

    def test_an_admin_still_can(self, setup):
        response = setup["clients"]["admin"].put(
            _url(setup), _replacement(setup, name="Variance HQ", organization_size="51-200"), format="json"
        )
        assert response.status_code == 200, response.content
        workspace = _fresh(setup)
        assert workspace.name == "Variance HQ"
        assert workspace.organization_size == "51-200"


@pytest.mark.contract
class TestChangingTheWorkspace:
    @pytest.mark.parametrize("who", ["member", "guest", "outsider"])
    def test_only_admins_change_it(self, setup, who):
        changes = {"name": "Taken over", "is_rbac_enabled": True}
        response = setup["clients"][who].patch(_url(setup), changes, format="json")
        assert response.status_code == 403, response.content
        workspace = _fresh(setup)
        assert workspace.name == "Test Workspace"
        assert workspace.is_rbac_enabled is False

    def test_an_admin_still_can(self, setup):
        response = setup["clients"]["admin"].patch(_url(setup), {"name": "Variance HQ"}, format="json")
        assert response.status_code == 200, response.content
        assert _fresh(setup).name == "Variance HQ"

    @pytest.mark.parametrize("who", ["admin", "member", "guest"])
    def test_everyone_in_the_workspace_still_reads_it(self, setup, who):
        response = setup["clients"][who].get(_url(setup))
        assert response.status_code == 200, response.content
        assert response.json()["slug"] == setup["workspace"].slug
