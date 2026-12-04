# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# The Workplace task statuses in every project of project tasks (user's request, 4 Dec 2026), in Workplace's order:
# Open, Waiting for more Information, Waiting for Billing/Task Approval, On Hold, Accepted, Enhancement, In Progress,
# Completed, Completed on Sandbox, Canceled, Deferred, Fixed, Resolved, Reopen, Suggestion, Reject, Duplicate, TBD,
# Reopen Closed.
#
# * Todo becomes Open and Cancelled becomes Canceled (their tasks keep them); In Progress, On Hold and Completed stay;
#   the others are added where missing. Each sits in the group that keeps the app's rules right (tabs, timer, reports).
# * Open is where a new task starts. Backlog goes where no task uses it (it isn't a Workplace status).
# * Helpdesk ticket projects keep their own statuses. Running it again changes nothing.

from django.db import migrations
from django.db.models import Q
from django.template.defaultfilters import slugify
from django.utils import timezone

# name, group, color; the order is the Workplace order
STATUSES = [
    ("Open", "unstarted", "#60646C"),
    ("Waiting for more Information", "started", "#8B5CF6"),
    ("Waiting for Billing/Task Approval", "started", "#A855F7"),
    ("On Hold", "started", "#F97316"),
    ("Accepted", "unstarted", "#0EA5E9"),
    ("Enhancement", "unstarted", "#06B6D4"),
    ("In Progress", "started", "#F59E0B"),
    ("Completed", "completed", "#46A758"),
    ("Completed on Sandbox", "completed", "#22C55E"),
    ("Canceled", "cancelled", "#9AA4BC"),
    ("Deferred", "backlog", "#94A3B8"),
    ("Fixed", "completed", "#16A34A"),
    ("Resolved", "completed", "#15803D"),
    ("Reopen", "started", "#EF4444"),
    ("Suggestion", "unstarted", "#3B82F6"),
    ("Reject", "cancelled", "#B91C1C"),
    ("Duplicate", "cancelled", "#64748B"),
    ("TBD", "unstarted", "#A3A3A3"),
    ("Reopen Closed", "started", "#DC2626"),
]
RENAMES = {"todo": "Open", "cancelled": "Canceled"}


def add_statuses(apps, schema_editor):
    Project = apps.get_model("db", "Project")
    State = apps.get_model("db", "State")
    Issue = apps.get_model("db", "Issue")

    projects = Project.objects.filter(is_ticket_project=False, deleted_at__isnull=True).values_list(
        "id", "workspace_id"
    )
    now = timezone.now()
    for project_id, workspace_id in projects.iterator():
        live = State.objects.filter(project_id=project_id, deleted_at__isnull=True)
        by_name = {state.name.lower(): state for state in live}

        # Todo -> Open, Cancelled -> Canceled (unless the new name is taken)
        for old, new in RENAMES.items():
            if old in by_name and new.lower() not in by_name:
                state = by_name.pop(old)
                state.name, state.slug = new, slugify(new)
                state.save(update_fields=["name", "slug"])
                by_name[new.lower()] = state

        missing = []
        for index, (name, group, color) in enumerate(STATUSES):
            sequence = (index + 1) * 1000
            state = by_name.get(name.lower())
            if state is None:
                missing.append(
                    State(
                        name=name,
                        slug=slugify(name),
                        group=group,
                        color=color,
                        sequence=sequence,
                        project_id=project_id,
                        workspace_id=workspace_id,
                    )
                )
            elif state.sequence != sequence:
                state.sequence = sequence
                state.save(update_fields=["sequence"])
        if missing:
            State.objects.bulk_create(missing, batch_size=100)

        # a new task starts at Open
        State.objects.filter(project_id=project_id, deleted_at__isnull=True).exclude(name="Open").filter(
            default=True
        ).update(default=False)
        State.objects.filter(project_id=project_id, deleted_at__isnull=True, name="Open").update(default=True)

        # Backlog isn't a Workplace status: it goes where no task (not even a deleted one) is in it
        backlog = State.objects.filter(
            Q(name__iexact="Backlog"), project_id=project_id, deleted_at__isnull=True
        ).first()
        if backlog and not Issue.objects.filter(state_id=backlog.id).exists():
            backlog.deleted_at = now
            backlog.save(update_fields=["deleted_at"])


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0158_display_name_is_full_name"),
    ]

    operations = [migrations.RunPython(add_statuses, migrations.RunPython.noop)]
