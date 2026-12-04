# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Migration 0160: Workplace descriptions stored with escaped tags become real HTML.

* escaped tags (&lt;strong&gt;, &lt;br /&gt;, &lt;a href="..."&gt;) become real ones; other text stays as it is;
* the result is sanitized (a <script> that was only escaped text doesn't become a script);
* the search text follows; a description without escaped tags isn't touched; running it again changes nothing.
"""

import importlib

import pytest
from django.apps import apps

from plane.db.models import Issue, Project, State

migration = importlib.import_module("plane.db.migrations.0160_unescape_workplace_descriptions")

ESCAPED = (
    "<p>Apply updates on Verbix&lt;br /&gt;</p><p>&lt;strong&gt;Report&lt;/strong&gt; - "
    '&lt;a href="https://drive.google.com/x"&gt;link&lt;/a&gt; and 3 &lt; 5</p>'
)


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Verbix", identifier="VERBIX", workspace=workspace, created_by=create_user)
    State.objects.create(name="Open", project=project, workspace=workspace, group="unstarted", default=True)
    return project


def _issue(project, html):
    issue = Issue.objects.create(name="Task", project=project, workspace=project.workspace)
    Issue.objects.filter(pk=issue.pk).update(description_html=html, description_stripped="old")
    return issue


@pytest.mark.contract
def test_escaped_tags_become_real_html(project):
    issue = _issue(project, ESCAPED)
    migration.fix_descriptions(apps, None)
    issue.refresh_from_db()
    html = issue.description_html
    assert "<strong>Report</strong>" in html
    assert '<a href="https://drive.google.com/x"' in html and ">link</a>" in html
    assert "<br>" in html and "&lt;br" not in html
    assert "3 &lt; 5" in html  # plain text that isn't a tag stays as it is
    assert "Report - link" in issue.description_stripped

    # again: nothing changes
    migration.fix_descriptions(apps, None)
    issue.refresh_from_db()
    assert issue.description_html == html


@pytest.mark.contract
def test_an_escaped_script_does_not_become_one(project):
    issue = _issue(project, "<p>&lt;b&gt;hi&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;</p>")
    migration.fix_descriptions(apps, None)
    issue.refresh_from_db()
    assert "<b>hi</b>" in issue.description_html
    assert "<script" not in issue.description_html


@pytest.mark.contract
def test_other_descriptions_are_left_alone(project):
    issue = _issue(project, "<p>Plain <strong>already formatted</strong> text</p>")
    migration.fix_descriptions(apps, None)
    issue.refresh_from_db()
    assert issue.description_html == "<p>Plain <strong>already formatted</strong> text</p>"
    assert issue.description_stripped == "old"
