# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import models
from django.template.defaultfilters import slugify
from django.db.models import Q

# Module imports
from .project import ProjectBaseModel
from plane.db.mixins import SoftDeletionManager


class StateGroup(models.TextChoices):
    BACKLOG = "backlog", "Backlog"
    UNSTARTED = "unstarted", "Unstarted"
    STARTED = "started", "Started"
    COMPLETED = "completed", "Completed"
    CANCELLED = "cancelled", "Cancelled"
    TRIAGE = "triage", "Triage"


# Default states: Workplace's task statuses, in its order, Open being where a new task starts (user's request,
# 4 Dec 2026; projects made before then got them in migration 0159). Each is in the group that keeps the app's rules
# right: In Progress (timer start), On Hold and Completed (Save time log), tabs and reports go by them.
WORKPLACE_STATUSES = [
    ("Open", StateGroup.UNSTARTED.value, "#60646C"),
    ("Waiting for more Information", StateGroup.STARTED.value, "#8B5CF6"),
    ("Waiting for Billing/Task Approval", StateGroup.STARTED.value, "#A855F7"),
    ("On Hold", StateGroup.STARTED.value, "#F97316"),
    ("Accepted", StateGroup.UNSTARTED.value, "#0EA5E9"),
    ("Enhancement", StateGroup.UNSTARTED.value, "#06B6D4"),
    ("In Progress", StateGroup.STARTED.value, "#F59E0B"),
    ("Completed", StateGroup.COMPLETED.value, "#46A758"),
    ("Completed on Sandbox", StateGroup.COMPLETED.value, "#22C55E"),
    ("Canceled", StateGroup.CANCELLED.value, "#9AA4BC"),
    ("Deferred", StateGroup.BACKLOG.value, "#94A3B8"),
    ("Fixed", StateGroup.COMPLETED.value, "#16A34A"),
    ("Resolved", StateGroup.COMPLETED.value, "#15803D"),
    ("Reopen", StateGroup.STARTED.value, "#EF4444"),
    ("Suggestion", StateGroup.UNSTARTED.value, "#3B82F6"),
    ("Reject", StateGroup.CANCELLED.value, "#B91C1C"),
    ("Duplicate", StateGroup.CANCELLED.value, "#64748B"),
    ("TBD", StateGroup.UNSTARTED.value, "#A3A3A3"),
    ("Reopen Closed", StateGroup.STARTED.value, "#DC2626"),
]
DEFAULT_STATES = [
    {"name": name, "color": color, "sequence": (index + 1) * 1000, "group": group, "default": index == 0}
    for index, (name, group, color) in enumerate(WORKPLACE_STATUSES)
] + [
    {
        "name": "Triage",
        "color": "#4E5355",
        "sequence": 65000,
        "group": StateGroup.TRIAGE.value,
    },
]


class StateManager(SoftDeletionManager):
    """Default manager - excludes triage states"""

    def get_queryset(self):
        return super().get_queryset().exclude(group=StateGroup.TRIAGE.value)


class TriageStateManager(SoftDeletionManager):
    """Manager for triage states only"""

    def get_queryset(self):
        return super().get_queryset().filter(group=StateGroup.TRIAGE.value)


class State(ProjectBaseModel):
    name = models.CharField(max_length=255, verbose_name="State Name")
    description = models.TextField(verbose_name="State Description", blank=True)
    color = models.CharField(max_length=255, verbose_name="State Color")
    slug = models.SlugField(max_length=100, blank=True)
    sequence = models.FloatField(default=65535)
    group = models.CharField(
        choices=StateGroup.choices,
        default=StateGroup.BACKLOG,
        max_length=20,
    )
    is_triage = models.BooleanField(default=False)
    default = models.BooleanField(default=False)
    external_source = models.CharField(max_length=255, null=True, blank=True)
    external_id = models.CharField(max_length=255, blank=True, null=True)

    objects = StateManager()
    all_state_objects = models.Manager()
    triage_objects = TriageStateManager()

    def __str__(self):
        """Return name of the state"""
        return f"{self.name} <{self.project.name}>"

    class Meta:
        unique_together = ["name", "project", "deleted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["name", "project"],
                condition=Q(deleted_at__isnull=True),
                name="state_unique_name_project_when_deleted_at_null",
            )
        ]
        verbose_name = "State"
        verbose_name_plural = "States"
        db_table = "states"
        ordering = ("sequence",)

    def save(self, *args, **kwargs):
        self.slug = slugify(self.name)
        if self._state.adding:
            # Get the maximum sequence value from the database
            last_id = State.objects.filter(project=self.project).aggregate(largest=models.Max("sequence"))["largest"]
            # if last_id is not None
            if last_id is not None:
                self.sequence = last_id + 15000

        return super().save(*args, **kwargs)
