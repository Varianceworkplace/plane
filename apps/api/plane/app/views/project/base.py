# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import json


# Django imports
from django.contrib.postgres.aggregates import StringAgg
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import Exists, F, Max, OuterRef, Prefetch, Q, Subquery, Count, TextField
from django.db.models.functions import Cast
from django.utils import timezone

# Third Party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, ProjectMemberPermission, allow_permission
from plane.app.serializers import (
    DeployBoardSerializer,
    ProjectListSerializer,
    ProjectSerializer,
)
from plane.app.views.base import BaseAPIView, BaseViewSet
from plane.bgtasks.recent_visited_task import recent_visited_task
from plane.bgtasks.webhook_task import model_activity, webhook_activity
from plane.db.models import (
    UserFavorite,
    DeployBoard,
    Intake,
    IssueSequence,
    Project,
    ProjectDetail,
    ProjectIdentifier,
    ProjectMember,
    ProjectNetwork,
    ProjectTeam,
    ProjectUserProperty,
    State,
    DEFAULT_STATES,
    Workspace,
    WorkspaceMember,
)
from plane.db.models.intake import IntakeIssueStatus
from plane.utils.host import base_host
from plane.utils.project_identifier import next_project_identifier
from plane.utils.project_details import LEAD_OR_TEAM_ERROR, LEAD_REQUIRED_ERROR, parse_project_detail_payload
from plane.utils.task_details import NEW_PROJECT_FEATURES
from plane.utils.order_queryset import PROJECT_ORDER_BY_ALLOWLIST, sanitize_order_by
from plane.db.models.rbac import schedule_project_access_sync
from plane.utils.project_list import in_my_list_annotation
from plane.utils.rbac import is_rbac_enabled, rbac_profile


def with_member_ids(projects):
    """Each project's active, non-bot member ids (newest first), as ProjectListSerializer's `members` gives them.

    The member prefetch built a ProjectMember and a User object per membership, which took seconds once the projects
    had ~75,000 memberships between them; one row per membership still made a UUID object of each and turned it back
    into text for the response. So the database joins each project's ids into one text, split here."""
    projects = list(projects)
    member_ids = {project.id: [] for project in projects}
    for row in (
        ProjectMember.objects.filter(project_id__in=list(member_ids), is_active=True, member__is_bot=False)
        .order_by()
        .values("project_id")
        .annotate(ids=StringAgg(Cast("member_id", TextField()), delimiter=",", order_by=("-created_at",)))
    ):
        member_ids[row["project_id"]] = row["ids"].split(",") if row["ids"] else []
    for project in projects:
        project.member_ids = member_ids[project.id]
    return projects


class ProjectViewSet(BaseViewSet):
    # role-based access (plane.utils.work_item_visibility): the project action each change needs
    rbac_project_actions = {"create": "create", "update": "edit", "partial_update": "edit", "destroy": "delete"}

    serializer_class = ProjectListSerializer
    model = Project
    webhook_event = "project"
    use_read_replica = True

    def get_queryset(self):
        sort_order = ProjectUserProperty.objects.filter(
            user=self.request.user,
            project_id=OuterRef("pk"),
            workspace__slug=self.kwargs.get("slug"),
        ).values("sort_order")
        return self.filter_queryset(
            super()
            .get_queryset()
            .filter(workspace__slug=self.kwargs.get("slug"))
            .select_related("workspace", "workspace__owner", "default_assignee", "project_lead")
            .annotate(
                is_favorite=Exists(
                    UserFavorite.objects.filter(
                        user=self.request.user,
                        entity_identifier=OuterRef("pk"),
                        entity_type="project",
                        project_id=OuterRef("pk"),
                    )
                )
            )
            .annotate(
                member_role=ProjectMember.objects.filter(
                    project_id=OuterRef("pk"),
                    member_id=self.request.user.id,
                    is_active=True,
                ).values("role")
            )
            .annotate(
                anchor=DeployBoard.objects.filter(
                    entity_name="project",
                    entity_identifier=OuterRef("pk"),
                    workspace__slug=self.kwargs.get("slug"),
                ).values("anchor")
            )
            .annotate(sort_order=Subquery(sort_order))
            # the person's sidebar Projects list (Show in List / Hide from List)
            .annotate(in_my_list=in_my_list_annotation(self.request, self.kwargs.get("slug")))
            # the highest work item number, for next_work_item_sequence: one query for all projects, not one each
            .annotate(
                max_issue_sequence=Subquery(
                    IssueSequence.objects.filter(project_id=OuterRef("pk"))
                    .values("project_id")
                    .annotate(max_seq=Max("sequence"))
                    .values("max_seq")[:1]
                )
            )
            .prefetch_related(
                Prefetch(
                    "project_projectmember",
                    # only what the project list reads (member ids, active, bot): a project can have many members
                    queryset=ProjectMember.objects.filter(workspace__slug=self.kwargs.get("slug"), is_active=True)
                    .select_related("member")
                    .only("id", "project_id", "member_id", "is_active", "member__id", "member__is_bot"),
                    to_attr="members_list",
                )
            )
            .distinct()
        )

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def list_detail(self, request, slug):
        fields = [field for field in request.GET.get("fields", "").split(",") if field]
        # members come from with_member_ids, not the prefetch (much faster with many members)
        projects = self.get_queryset().prefetch_related(None).order_by("sort_order", "name")
        # an active membership of theirs, checked per project: joining the memberships multiplied each project by its
        # members before DISTINCT, ~8 s once projects had ~75,000 memberships. all_objects, as the join it replaces
        # didn't leave out soft-deleted rows either.
        is_member = Exists(
            ProjectMember.all_objects.filter(project_id=OuterRef("pk"), member=self.request.user, is_active=True)
        )
        if WorkspaceMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            is_active=True,
            role=ROLE.GUEST.value,
        ).exists():
            projects = projects.filter(is_member)

        if WorkspaceMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            is_active=True,
            role=ROLE.MEMBER.value,
        ).exists():
            projects = projects.filter(Q(is_member) | Q(network=2))

        # role-based access: only the projects the person's roles reach
        profile = rbac_profile(request, slug)
        if profile is not None:
            projects = projects.filter(profile.project_q("view"))

        if request.GET.get("per_page", False) and request.GET.get("cursor", False):
            return self.paginate(
                order_by=sanitize_order_by(
                    request.GET.get("order_by", "-created_at"),
                    PROJECT_ORDER_BY_ALLOWLIST,
                    "-created_at",
                ),
                request=request,
                queryset=(projects),
                on_results=lambda projects: ProjectListSerializer(with_member_ids(projects), many=True).data,
            )

        projects = ProjectListSerializer(with_member_ids(projects), many=True, fields=fields if fields else None).data
        return Response(projects, status=status.HTTP_200_OK)

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def list(self, request, slug):
        sort_order = ProjectUserProperty.objects.filter(
            user=self.request.user,
            project_id=OuterRef("pk"),
            workspace__slug=self.kwargs.get("slug"),
        ).values("sort_order")

        projects = (
            Project.objects.filter(workspace__slug=self.kwargs.get("slug"))
            .select_related("workspace", "workspace__owner", "default_assignee", "project_lead")
            .annotate(
                member_role=ProjectMember.objects.filter(
                    project_id=OuterRef("pk"),
                    member_id=self.request.user.id,
                    is_active=True,
                ).values("role")
            )
            .annotate(
                intake_count=Count(
                    "project_intakeissue",
                    filter=Q(
                        project_intakeissue__status=IntakeIssueStatus.PENDING.value,
                        project_intakeissue__deleted_at__isnull=True,
                    ),
                )
            )
            .annotate(inbox_view=F("intake_view"))
            .annotate(sort_order=Subquery(sort_order))
            .annotate(in_my_list=in_my_list_annotation(request, slug))
            .distinct()
        ).values(
            "id",
            "name",
            "identifier",
            "sort_order",
            "in_my_list",
            "logo_props",
            "member_role",
            "intake_count",
            "archived_at",
            "workspace",
            "cycle_view",
            "issue_views_view",
            "module_view",
            "page_view",
            "inbox_view",
            "is_time_tracking_enabled",
            "is_milestone_enabled",
            "is_task_details_enabled",
            "guest_view_all_features",
            "project_lead",
            "network",
            "created_at",
            "updated_at",
            "created_by",
            "updated_by",
        )

        # an active membership of theirs, checked per project (as in list_detail): joining the memberships for the
        # "member, or a public project" test kept every membership row of each public project, which multiplied the
        # rows before DISTINCT (and the pending intake count with them). all_objects, as the join it replaces didn't
        # leave out soft-deleted rows either.
        is_member = Exists(
            ProjectMember.all_objects.filter(project_id=OuterRef("pk"), member=self.request.user, is_active=True)
        )
        if WorkspaceMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            is_active=True,
            role=ROLE.GUEST.value,
        ).exists():
            projects = projects.filter(is_member)

        if WorkspaceMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            is_active=True,
            role=ROLE.MEMBER.value,
        ).exists():
            projects = projects.filter(Q(is_member) | Q(network=2))
        # role-based access: only the projects the person's roles reach
        profile = rbac_profile(request, slug)
        if profile is not None:
            projects = projects.filter(profile.project_q("view"))

        return Response(projects, status=status.HTTP_200_OK)

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def retrieve(self, request, slug, pk):
        project = self.get_queryset().filter(archived_at__isnull=True).filter(pk=pk).first()

        if project is None:
            return Response({"error": "Project does not exist"}, status=status.HTTP_404_NOT_FOUND)

        # role-based access: a project outside the person's scope is refused even to its members
        profile = rbac_profile(request, slug)
        if profile is not None and not profile.can_on_project_id("view", project.id):
            return Response({"error": "You do not have permission"}, status=status.HTTP_403_FORBIDDEN)

        member_ids = [str(project_member.member_id) for project_member in project.members_list]

        if str(request.user.id) not in member_ids:
            if project.network == ProjectNetwork.SECRET.value:
                return Response(
                    {"error": "You do not have permission"},
                    status=status.HTTP_403_FORBIDDEN,
                )
            else:
                return Response(
                    {"error": "You are not a member of this project"},
                    status=status.HTTP_409_CONFLICT,
                )

        recent_visited_task.delay(
            slug=slug,
            project_id=pk,
            entity_name="project",
            entity_identifier=pk,
            user_id=request.user.id,
        )

        serializer = ProjectListSerializer(project)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def create(self, request, slug):
        workspace = Workspace.objects.get(slug=slug)

        # The app's create form also sends the Workplace project fields; check them all before creating anything
        project_data = {key: value for key, value in request.data.items() if key != "project_details"}
        details = None
        if "project_details" in request.data:
            details, errors = parse_project_detail_payload(
                request.data.get("project_details"), require_all=True, workspace_id=workspace.id
            )
            # "Assigned To" is a person (the lead) or a team, never both
            team_id = details.get("assigned_team_id")
            if not project_data.get("project_lead") and not team_id and "assigned_team" not in errors:
                errors["project_lead"] = LEAD_REQUIRED_ERROR
            elif project_data.get("project_lead") and team_id:
                errors["project_lead"] = LEAD_OR_TEAM_ERROR
            if errors:
                return Response({"project_details": errors}, status=status.HTTP_400_BAD_REQUEST)

        # no Project ID given (the create form doesn't ask for one): the workspace's next PRO number
        if not str(project_data.get("identifier") or "").strip():
            project_data["identifier"] = next_project_identifier(workspace.id)

        serializer = ProjectSerializer(
            data={**NEW_PROJECT_FEATURES, **project_data}, context={"workspace_id": workspace.id}
        )
        if serializer.is_valid():
            # all or nothing: a failure part way must not leave a project behind that blocks its identifier
            with transaction.atomic():
                serializer.save()

                # Add the user as Administrator to the project
                _ = ProjectMember.objects.create(
                    project_id=serializer.data["id"],
                    member=request.user,
                    role=ROLE.ADMIN.value,
                )

                if serializer.data["project_lead"] is not None and str(serializer.data["project_lead"]) != str(
                    request.user.id
                ):
                    # with role-based access only the creator and workspace admins edit a project, so the lead
                    # works in it as a member
                    ProjectMember.objects.create(
                        project_id=serializer.data["id"],
                        member_id=serializer.data["project_lead"],
                        role=ROLE.MEMBER.value if is_rbac_enabled(workspace.id) else ROLE.ADMIN.value,
                    )

                State.objects.bulk_create(
                    [
                        State(
                            name=state["name"],
                            color=state["color"],
                            project=serializer.instance,
                            sequence=state["sequence"],
                            workspace=serializer.instance.workspace,
                            group=state["group"],
                            default=state.get("default", False),
                            created_by=request.user,
                        )
                        for state in DEFAULT_STATES
                    ]
                )

                if details is not None:
                    ProjectDetail.objects.create(project=serializer.instance, workspace=workspace, **details)

                # role-based access: a PM's new project belongs to the teams they lead
                profile = rbac_profile(request, slug)
                if profile is not None:
                    ProjectTeam.objects.bulk_create(
                        [
                            ProjectTeam(workspace=workspace, project=serializer.instance, team_id=team_id)
                            for team_id in profile.led_team_ids
                        ]
                    )

            project = self.get_queryset().filter(pk=serializer.data["id"]).first()

            # Create the model activity
            model_activity.delay(
                model_name="project",
                model_id=str(project.id),
                requested_data=project_data,
                current_instance=None,
                actor_id=request.user.id,
                slug=slug,
                origin=base_host(request=request, is_app=True),
            )

            serializer = ProjectListSerializer(project)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def partial_update(self, request, slug, pk=None):
        # try:
        is_workspace_admin = WorkspaceMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            is_active=True,
            role=ROLE.ADMIN.value,
        ).exists()

        is_project_admin = ProjectMember.objects.filter(
            member=request.user,
            workspace__slug=slug,
            project_id=pk,
            role=ROLE.ADMIN.value,
            is_active=True,
        ).exists()

        # Return error for if the user is neither workspace admin nor project admin
        if not is_project_admin and not is_workspace_admin:
            return Response(
                {"error": "You don't have the required permissions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        workspace = Workspace.objects.get(slug=slug)

        project = Project.objects.get(pk=pk, workspace__slug=slug)
        intake_view = request.data.get("inbox_view", project.intake_view)
        current_instance = json.dumps(ProjectSerializer(project).data, cls=DjangoJSONEncoder)
        if project.archived_at:
            return Response(
                {"error": "Archived projects cannot be updated"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ProjectSerializer(
            project,
            data={**request.data, "intake_view": intake_view},
            context={"workspace_id": workspace.id},
            partial=True,
        )

        if serializer.is_valid():
            serializer.save()
            # a new lead who isn't in the project joins it, as when the project is created with them as lead
            lead_id = request.data.get("project_lead")
            if (
                lead_id
                and WorkspaceMember.objects.filter(
                    workspace_id=project.workspace_id, member_id=lead_id, is_active=True, role__gte=ROLE.MEMBER.value
                ).exists()
            ):
                lead_role = ROLE.MEMBER.value if is_rbac_enabled(project.workspace_id) else ROLE.ADMIN.value
                lead_row = ProjectMember.objects.filter(project_id=project.id, member_id=lead_id).first()
                if lead_row is None:
                    ProjectMember.objects.create(project_id=project.id, member_id=lead_id, role=lead_role)
                elif not lead_row.is_active:
                    lead_row.is_active, lead_row.role = True, max(lead_row.role or 0, lead_role)
                    lead_row.save(update_fields=["is_active", "role"])
            # a project is assigned to a person or a team: picking a lead takes the team off it
            if request.data.get("project_lead") and ProjectDetail.objects.filter(
                project=project, assigned_team__isnull=False
            ).update(assigned_team=None):
                schedule_project_access_sync(project.workspace_id)
            if intake_view:
                intake = Intake.objects.filter(project=project, is_default=True).first()
                if not intake:
                    Intake.objects.create(
                        name=f"{project.name} Intake",
                        project=project,
                        is_default=True,
                    )

            project = self.get_queryset().filter(pk=serializer.data["id"]).first()

            model_activity.delay(
                model_name="project",
                model_id=str(project.id),
                requested_data=request.data,
                current_instance=current_instance,
                actor_id=request.user.id,
                slug=slug,
                origin=base_host(request=request, is_app=True),
            )
            serializer = ProjectListSerializer(project)
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, slug, pk):
        if (
            WorkspaceMember.objects.filter(
                member=request.user,
                workspace__slug=slug,
                is_active=True,
                role=ROLE.ADMIN.value,
            ).exists()
            or ProjectMember.objects.filter(
                member=request.user,
                workspace__slug=slug,
                project_id=pk,
                role=ROLE.ADMIN.value,
                is_active=True,
            ).exists()
        ):
            project = Project.objects.get(pk=pk, workspace__slug=slug)
            project.delete()
            webhook_activity.delay(
                event="project",
                verb="deleted",
                field=None,
                old_value=None,
                new_value=None,
                actor_id=request.user.id,
                slug=slug,
                current_site=base_host(request=request, is_app=True),
                event_id=project.id,
                old_identifier=None,
                new_identifier=None,
            )
            # Delete the project members
            DeployBoard.objects.filter(project_id=pk, workspace__slug=slug).delete()

            # Delete the user favorite
            UserFavorite.objects.filter(project_id=pk, workspace__slug=slug).delete()

            return Response(status=status.HTTP_204_NO_CONTENT)
        else:
            return Response(
                {"error": "You don't have the required permissions."},
                status=status.HTTP_403_FORBIDDEN,
            )


class ProjectArchiveUnarchiveEndpoint(BaseAPIView):
    # role-based access (plane.utils.work_item_visibility): the project action each change needs
    rbac_project_actions = {"POST": "edit", "DELETE": "edit"}

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id):
        project = Project.objects.get(pk=project_id, workspace__slug=slug)
        project.archived_at = timezone.now()
        project.save()
        UserFavorite.objects.filter(workspace__slug=slug, project=project_id).delete()
        return Response({"archived_at": str(project.archived_at)}, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def delete(self, request, slug, project_id):
        project = Project.objects.get(pk=project_id, workspace__slug=slug)
        project.archived_at = None
        project.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectIdentifierEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def get(self, request, slug):
        name = request.GET.get("name", "").strip().upper()

        if name == "":
            return Response({"error": "Name is required"}, status=status.HTTP_400_BAD_REQUEST)

        exists = ProjectIdentifier.objects.filter(name=name, workspace__slug=slug).values("id", "name", "project")

        return Response({"exists": len(exists), "identifiers": exists}, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def delete(self, request, slug):
        name = request.data.get("name", "").strip().upper()

        if name == "":
            return Response({"error": "Name is required"}, status=status.HTTP_400_BAD_REQUEST)

        if Project.objects.filter(identifier=name, workspace__slug=slug).exists():
            return Response(
                {"error": "Cannot delete an identifier of an existing project"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ProjectIdentifier.objects.filter(name=name, workspace__slug=slug).delete()

        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectUserViewsEndpoint(BaseAPIView):
    def post(self, request, slug, project_id):
        project = Project.objects.get(pk=project_id, workspace__slug=slug)

        project_member = ProjectMember.objects.filter(member=request.user, project=project, is_active=True).first()

        if project_member is None:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        view_props = project_member.view_props
        default_props = project_member.default_props
        preferences = project_member.preferences
        sort_order = project_member.sort_order

        project_member.view_props = request.data.get("view_props", view_props)
        project_member.default_props = request.data.get("default_props", default_props)
        project_member.preferences = request.data.get("preferences", preferences)
        project_member.sort_order = request.data.get("sort_order", sort_order)

        project_member.save()

        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectFavoritesViewSet(BaseViewSet):
    model = UserFavorite

    def get_queryset(self):
        return self.filter_queryset(
            super()
            .get_queryset()
            .filter(workspace__slug=self.kwargs.get("slug"))
            .filter(user=self.request.user)
            .select_related("project", "project__project_lead", "project__default_assignee")
            .select_related("workspace", "workspace__owner")
        )

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def create(self, request, slug):
        _ = UserFavorite.objects.create(
            user=request.user,
            entity_type="project",
            entity_identifier=request.data.get("project"),
            project_id=request.data.get("project"),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    def destroy(self, request, slug, project_id):
        project_favorite = UserFavorite.objects.get(
            entity_identifier=project_id,
            entity_type="project",
            project=project_id,
            user=request.user,
            workspace__slug=slug,
        )
        project_favorite.delete(soft=False)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeployBoardViewSet(BaseViewSet):
    permission_classes = [ProjectMemberPermission]
    serializer_class = DeployBoardSerializer
    model = DeployBoard
    # publishing is changing the project: with role-based access only its creator and workspace admins
    rbac_project_actions = {"create": "edit", "partial_update": "edit", "destroy": "edit"}

    def list(self, request, slug, project_id):
        project_deploy_board = DeployBoard.objects.filter(
            entity_name="project", entity_identifier=project_id, workspace__slug=slug
        ).first()

        serializer = DeployBoardSerializer(project_deploy_board)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def create(self, request, slug, project_id):
        comments = request.data.get("is_comments_enabled", False)
        reactions = request.data.get("is_reactions_enabled", False)
        intake = request.data.get("intake", None)
        votes = request.data.get("is_votes_enabled", False)
        views = request.data.get(
            "views",
            {
                "list": True,
                "kanban": True,
                "calendar": True,
                "gantt": True,
                "spreadsheet": True,
            },
        )

        project_deploy_board, _ = DeployBoard.objects.get_or_create(
            entity_name="project", entity_identifier=project_id, project_id=project_id
        )
        project_deploy_board.intake = intake
        project_deploy_board.view_props = views
        project_deploy_board.is_votes_enabled = votes
        project_deploy_board.is_comments_enabled = comments
        project_deploy_board.is_reactions_enabled = reactions

        project_deploy_board.save()

        serializer = DeployBoardSerializer(project_deploy_board)
        return Response(serializer.data, status=status.HTTP_200_OK)
