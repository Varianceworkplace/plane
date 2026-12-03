# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""People are shown by their full name everywhere (user's request, 3 Dec 2026): a user's display name follows their
first and last name; an account without either keeps one of its own (from the email)."""

from uuid import uuid4

import pytest

from plane.db.models import User


def _user(**fields):
    uid = uuid4().hex[:8]
    return User.objects.create(email=f"person-{uid}@variance.test", username=f"person_{uid}", **fields)


@pytest.mark.unit
@pytest.mark.django_db
class TestDisplayNameIsTheFullName:
    def test_a_new_account_is_shown_by_its_full_name(self):
        assert _user(first_name="Ankit", last_name="Patel", display_name="Ankitp").display_name == "Ankit Patel"

    def test_it_follows_a_name_change(self):
        user = _user(first_name="Ankit", last_name="Patel")
        user.last_name = "Solanki"
        user.save()
        assert User.objects.get(pk=user.pk).display_name == "Ankit Solanki"

    def test_one_name_is_enough(self):
        assert _user(first_name="Ankit").display_name == "Ankit"

    def test_an_account_without_a_name_keeps_its_own(self):
        user = _user()
        assert user.display_name and user.display_name.startswith("person-")
