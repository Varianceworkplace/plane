# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A new project's identifier (the prefix of its task numbers, e.g. PRO1294-2) when none is given.

The Create Project form doesn't ask for one (user's request, 4 Dec 2026): the project gets the workspace's next number
in Workplace's own pattern, PRO<n>, one more than the highest PRO number ever used there (deleted and archived
projects included, so a number is never reused).
"""

import re

from plane.db.models import Project, ProjectIdentifier

PREFIX = "PRO"
NUMBERED = re.compile(rf"^{PREFIX}(\d+)$")


def next_project_identifier(workspace_id):
    """PRO<n> after the highest PRO number in the workspace (PRO1 when there is none)."""
    names = list(Project.all_objects.filter(workspace_id=workspace_id).values_list("identifier", flat=True))
    names += list(ProjectIdentifier.all_objects.filter(workspace_id=workspace_id).values_list("name", flat=True))
    numbers = [int(match.group(1)) for name in names if name and (match := NUMBERED.match(name))]
    return f"{PREFIX}{max(numbers, default=0) + 1}"
