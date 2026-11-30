# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Welcome screen (Settings > Welcome screen): the animated welcome every member sees once a day.

A workspace admin picks one of the designs, or none; "" (none) means no welcome screen, and people go straight to the
app. Every member reads the choice (it is also on the workspace itself, read-only there); only admins change it.

It plays once a day per person: the first time they open Variance Workplace that day, in their own time zone. The
person's workspace list says whether it is due (add_welcome_screen_due), so the app shows it in its very first frame,
before the dashboard; as it plays, the app claims the day (WorkspaceWelcomeScreenClaimEndpoint), so signing out and back
in, another tab or another device the same day doesn't play it again.
"""

# Python imports
from zoneinfo import ZoneInfo

# Django imports
from django.db import IntegrityError, transaction
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Profile, WelcomeScreenView, Workspace
from plane.db.models.workspace import WELCOME_SCREEN_DESIGNS

DESIGN_KEYS = [key for key, _ in WELCOME_SCREEN_DESIGNS]
# the company's days while a person's and the workspace's time zones are still the default UTC (as in Attendance)
DEFAULT_TIMEZONE = "Asia/Kolkata"


def _now():
    """The moment of the request (tests set it)."""
    return timezone.now()


def _zone(user, workspace_timezone):
    """The person's time zone, else the workspace's, else the company's."""
    for name in (getattr(user, "user_timezone", None), workspace_timezone):
        if name and name != "UTC":
            try:
                return ZoneInfo(name)
            except Exception:
                continue
    return ZoneInfo(DEFAULT_TIMEZONE)


def _today(user, workspace_timezone):
    """The person's date now."""
    return _now().astimezone(_zone(user, workspace_timezone)).date()


def add_welcome_screen_due(user, workspaces):
    """Marks each workspace of the person's workspace list (serialized dicts) with `welcome_screen_due`: it has a design
    and they haven't seen it today. Read only; playing it claims the day (claim_welcome_screen_day)."""
    with_design = [w for w in workspaces if w.get("welcome_screen_design")]
    seen = {}
    if with_design:
        seen = {
            str(workspace_id): day
            for workspace_id, day in WelcomeScreenView.objects.filter(
                member=user, workspace_id__in=[w["id"] for w in with_design]
            ).values_list("workspace_id", "last_seen_on")
        }
    for workspace in workspaces:
        if "welcome_screen_design" not in workspace:
            continue  # the request asked for other fields only
        workspace["welcome_screen_due"] = bool(workspace.get("welcome_screen_design")) and seen.get(
            str(workspace["id"])
        ) != _today(user, workspace.get("timezone"))
    return workspaces


def welcome_screen_hint(user):
    """At sign-in: "<design>|<slug>" when the workspace the person lands in (as get_redirection_path picks it) has a
    welcome screen they haven't seen today, else None. The page paints the welcome's first frame from it before the
    app has loaded (WelcomeScreenHintMiddleware sets it as a cookie). Read only; playing it claims the day."""
    profile = Profile.objects.filter(user=user).first()
    if not profile or not profile.is_onboarded:
        return None
    mine = Workspace.objects.filter(workspace_member__member=user, workspace_member__is_active=True)
    workspace = (profile.last_workspace_id and mine.filter(pk=profile.last_workspace_id).first()) or mine.order_by(
        "created_at"
    ).first()
    if not workspace or not workspace.welcome_screen_design:
        return None
    if WelcomeScreenView.objects.filter(
        workspace=workspace, member=user, last_seen_on=_today(user, workspace.timezone)
    ).exists():
        return None
    return f"{workspace.welcome_screen_design}|{workspace.slug}"


def claim_welcome_screen_day(workspace, user):
    """True when this is the person's first visit today (their time zone), recording it at once; False otherwise.
    Two requests at the same moment can't both get True: the update and the unique row settle it in the database."""
    today = _today(user, workspace.timezone)
    views = WelcomeScreenView.objects.filter(workspace=workspace, member=user)
    if views.exclude(last_seen_on=today).update(last_seen_on=today, updated_at=timezone.now(), updated_by=user):
        return True
    if views.exists():
        return False
    try:
        with transaction.atomic():
            WelcomeScreenView.objects.create(workspace=workspace, member=user, last_seen_on=today)
    except IntegrityError:
        return False
    return True


def _payload(workspace):
    return {
        "design": workspace.welcome_screen_design or None,
        "designs": [{"key": key, "label": label} for key, label in WELCOME_SCREEN_DESIGNS],
    }


class WorkspaceWelcomeScreenEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = Workspace.objects.get(slug=slug)
        return Response(_payload(workspace), status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug):
        if "design" not in request.data:
            return Response({"design": "Send a design, or null for none."}, status=status.HTTP_400_BAD_REQUEST)
        design = request.data.get("design")
        if design in (None, ""):
            design = ""
        elif not isinstance(design, str) or design not in DESIGN_KEYS:
            return Response(
                {"design": f"Pick one of: {', '.join(DESIGN_KEYS)}, or null for none."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        workspace = Workspace.objects.get(slug=slug)
        if workspace.welcome_screen_design != design:
            workspace.welcome_screen_design = design
            workspace.save(update_fields=["welcome_screen_design", "updated_at", "updated_by"])
        return Response(_payload(workspace), status=status.HTTP_200_OK)


class WorkspaceWelcomeScreenClaimEndpoint(BaseAPIView):
    """Asked once when the app opens: should this person see the welcome screen now? Yes only while the workspace has
    a design and this is their first visit today; asking records the day, so later visits that day get no. With no
    design nothing is recorded, so a design picked later in the day still plays at their next visit."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        workspace = Workspace.objects.get(slug=slug)
        design = workspace.welcome_screen_design or None
        show = bool(design) and claim_welcome_screen_day(workspace, request.user)
        return Response({"design": design, "show": show}, status=status.HTTP_200_OK)
