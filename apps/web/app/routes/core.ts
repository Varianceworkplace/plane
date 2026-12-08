/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { index, layout, route } from "@react-router/dev/routes";
import type { RouteConfig, RouteConfigEntry } from "@react-router/dev/routes";

export const coreRoutes: RouteConfigEntry[] = [
  // ========================================================================
  // USER MANAGEMENT ROUTES
  // ========================================================================

  // Home - Sign In
  layout("./(home)/layout.tsx", [index("./(home)/page.tsx")]),

  // Sign Up
  layout("./(all)/sign-up/layout.tsx", [route("sign-up", "./(all)/sign-up/page.tsx")]),

  // Account Routes - Password Management
  layout("./(all)/accounts/forgot-password/layout.tsx", [
    route("accounts/forgot-password", "./(all)/accounts/forgot-password/page.tsx"),
  ]),
  layout("./(all)/accounts/reset-password/layout.tsx", [
    route("accounts/reset-password", "./(all)/accounts/reset-password/page.tsx"),
  ]),
  layout("./(all)/accounts/set-password/layout.tsx", [
    route("accounts/set-password", "./(all)/accounts/set-password/page.tsx"),
  ]),

  // Create Workspace
  layout("./(all)/create-workspace/layout.tsx", [route("create-workspace", "./(all)/create-workspace/page.tsx")]),

  // Onboarding
  layout("./(all)/onboarding/layout.tsx", [route("onboarding", "./(all)/onboarding/page.tsx")]),

  // Invitations
  layout("./(all)/invitations/layout.tsx", [route("invitations", "./(all)/invitations/page.tsx")]),

  // Workspace Invitations
  layout("./(all)/workspace-invitations/layout.tsx", [
    route("workspace-invitations", "./(all)/workspace-invitations/page.tsx"),
  ]),

  // ========================================================================
  // ALL APP ROUTES
  // ========================================================================
  layout("./(all)/layout.tsx", [
    // ======================================================================
    // WORKSPACE-SCOPED ROUTES
    // ======================================================================
    layout("./(all)/[workspaceSlug]/layout.tsx", [
      // ====================================================================
      // PROJECTS APP SECTION - WORKSPACE LEVEL ROUTES
      // ====================================================================
      layout("./(all)/[workspaceSlug]/(projects)/layout.tsx", [
        // --------------------------------------------------------------------
        // WORKSPACE LEVEL ROUTES
        // --------------------------------------------------------------------

        // Workspace Home
        route(":workspaceSlug", "./(all)/[workspaceSlug]/(projects)/page.tsx"),

        // Active Cycles
        layout("./(all)/[workspaceSlug]/(projects)/active-cycles/layout.tsx", [
          route(":workspaceSlug/active-cycles", "./(all)/[workspaceSlug]/(projects)/active-cycles/page.tsx"),
        ]),

        // Analytics
        layout("./(all)/[workspaceSlug]/(projects)/analytics/[tabId]/layout.tsx", [
          route(":workspaceSlug/analytics/:tabId", "./(all)/[workspaceSlug]/(projects)/analytics/[tabId]/page.tsx"),
        ]),

        // Browse
        layout("./(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout.tsx", [
          route(":workspaceSlug/browse/:workItem", "./(all)/[workspaceSlug]/(projects)/browse/[workItem]/page.tsx"),
        ]),

        // Drafts
        layout("./(all)/[workspaceSlug]/(projects)/drafts/layout.tsx", [
          route(":workspaceSlug/drafts", "./(all)/[workspaceSlug]/(projects)/drafts/page.tsx"),
        ]),

        // Notifications
        layout("./(all)/[workspaceSlug]/(projects)/notifications/layout.tsx", [
          route(":workspaceSlug/notifications", "./(all)/[workspaceSlug]/(projects)/notifications/page.tsx"),
        ]),

        // Profile
        layout("./(all)/[workspaceSlug]/(projects)/profile/[userId]/layout.tsx", [
          route(":workspaceSlug/profile/:userId", "./(all)/[workspaceSlug]/(projects)/profile/[userId]/page.tsx"),
          route(
            ":workspaceSlug/profile/:userId/:profileViewId",
            "./(all)/[workspaceSlug]/(projects)/profile/[userId]/[profileViewId]/page.tsx"
          ),
          route(
            ":workspaceSlug/profile/:userId/activity",
            "./(all)/[workspaceSlug]/(projects)/profile/[userId]/activity/page.tsx"
          ),
        ]),

        // Stickies
        layout("./(all)/[workspaceSlug]/(projects)/stickies/layout.tsx", [
          route(":workspaceSlug/stickies", "./(all)/[workspaceSlug]/(projects)/stickies/page.tsx"),
        ]),

        // Tickets (helpdesk)
        layout("./(all)/[workspaceSlug]/(projects)/tickets/layout.tsx", [
          route(":workspaceSlug/tickets", "./(all)/[workspaceSlug]/(projects)/tickets/page.tsx"),
          route(":workspaceSlug/tickets/new", "./(all)/[workspaceSlug]/(projects)/tickets/new/page.tsx"),
          route(":workspaceSlug/tickets/:ticketId", "./(all)/[workspaceSlug]/(projects)/tickets/[ticketId]/page.tsx"),
          route(
            ":workspaceSlug/tickets/:ticketId/edit",
            "./(all)/[workspaceSlug]/(projects)/tickets/[ticketId]/edit/page.tsx"
          ),
        ]),

        // Project Milestones (every project's milestones in one place)
        layout("./(all)/[workspaceSlug]/(projects)/milestones/layout.tsx", [
          route(":workspaceSlug/milestones", "./(all)/[workspaceSlug]/(projects)/milestones/page.tsx"),
          // read-only, for people who aren't in the milestone's project
          route(
            ":workspaceSlug/milestones/:milestoneId",
            "./(all)/[workspaceSlug]/(projects)/milestones/[milestoneId]/page.tsx"
          ),
        ]),

        // Project Tasks (every project task the person may see, newest first, like Workplace's Project Tasks list)
        layout("./(all)/[workspaceSlug]/(projects)/project-tasks/layout.tsx", [
          route(":workspaceSlug/project-tasks", "./(all)/[workspaceSlug]/(projects)/project-tasks/page.tsx"),
          route(
            ":workspaceSlug/project-tasks/:globalViewId",
            "./(all)/[workspaceSlug]/(projects)/project-tasks/[globalViewId]/page.tsx"
          ),
        ]),

        // Time Sheet (time entries: own, team's, the levels below)
        layout("./(all)/[workspaceSlug]/(projects)/timesheet/layout.tsx", [
          route(":workspaceSlug/timesheet", "./(all)/[workspaceSlug]/(projects)/timesheet/page.tsx"),
          route(":workspaceSlug/timesheet/:entryId", "./(all)/[workspaceSlug]/(projects)/timesheet/[entryId]/page.tsx"),
        ]),

        // Holidays (the company's holiday list: everyone reads it, admins and HR keep it)
        layout("./(all)/[workspaceSlug]/(projects)/holidays/layout.tsx", [
          route(":workspaceSlug/holidays", "./(all)/[workspaceSlug]/(projects)/holidays/page.tsx"),
        ]),

        // Reports (worklog charts)
        layout("./(all)/[workspaceSlug]/(projects)/reports/layout.tsx", [
          route(
            ":workspaceSlug/reports/:reportType",
            "./(all)/[workspaceSlug]/(projects)/reports/[reportType]/page.tsx"
          ),
        ]),

        // Workspace Views
        layout("./(all)/[workspaceSlug]/(projects)/workspace-views/layout.tsx", [
          route(":workspaceSlug/workspace-views", "./(all)/[workspaceSlug]/(projects)/workspace-views/page.tsx"),
          route(
            ":workspaceSlug/workspace-views/:globalViewId",
            "./(all)/[workspaceSlug]/(projects)/workspace-views/[globalViewId]/page.tsx"
          ),
        ]),

        // Archived Projects
        layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/archives/layout.tsx", [
          route(
            ":workspaceSlug/projects/archives",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/archives/page.tsx"
          ),
        ]),

        // --------------------------------------------------------------------
        // PROJECT LEVEL ROUTES
        // --------------------------------------------------------------------

        // Project List
        layout("./(all)/[workspaceSlug]/(projects)/projects/(list)/layout.tsx", [
          route(":workspaceSlug/projects", "./(all)/[workspaceSlug]/(projects)/projects/(list)/page.tsx"),
        ]),

        // Project Detail
        layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/layout.tsx", [
          // Project Issues List
          layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(list)/layout.tsx", [
            route(
              ":workspaceSlug/projects/:projectId/issues",
              "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(list)/page.tsx"
            ),
          ]),
          // Issue Detail
          route(
            ":workspaceSlug/projects/:projectId/issues/:issueId",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(detail)/[issueId]/page.tsx"
          ),

          // Removed features (Cycles, Modules, Views, Pages, Intake and their archives; Inbox was Intake's old name): an
          // old link opens the project's task list. They stay inside this layout: mergeRoutes (routes/helper.ts) keeps
          // one top-level route per file.
          route(":workspaceSlug/projects/:projectId/cycles", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-cycles",
          }),
          route(
            ":workspaceSlug/projects/:projectId/cycles/:cycleId",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-cycles-cycleId",
            }
          ),
          route(":workspaceSlug/projects/:projectId/modules", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-modules",
          }),
          route(
            ":workspaceSlug/projects/:projectId/modules/:moduleId",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-modules-moduleId",
            }
          ),
          route(":workspaceSlug/projects/:projectId/views", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-views",
          }),
          route(
            ":workspaceSlug/projects/:projectId/views/:viewId",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-views-viewId",
            }
          ),
          route(":workspaceSlug/projects/:projectId/pages", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-pages",
          }),
          route(
            ":workspaceSlug/projects/:projectId/pages/:pageId",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-pages-pageId",
            }
          ),
          route(":workspaceSlug/projects/:projectId/intake", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-intake",
          }),
          route(":workspaceSlug/projects/:projectId/inbox", "./routes/redirects/core/project-removed-feature.tsx", {
            id: "project-removed-inbox",
          }),
          route(
            ":workspaceSlug/projects/:projectId/archives/cycles",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-archives-cycles",
            }
          ),
          route(
            ":workspaceSlug/projects/:projectId/archives/modules",
            "./routes/redirects/core/project-removed-feature.tsx",
            {
              id: "project-removed-archives-modules",
            }
          ),

          // Milestones
          route(
            ":workspaceSlug/projects/:projectId/milestones",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/milestones/(list)/page.tsx"
          ),
          route(
            ":workspaceSlug/projects/:projectId/milestones/:milestoneId",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/milestones/(detail)/[milestoneId]/page.tsx"
          ),
          // Timesheet: the project's time entries (its Worklogs page before 2 Dec 2026)
          route(
            ":workspaceSlug/projects/:projectId/timesheet",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/timesheet/page.tsx"
          ),
          // Summary
          route(
            ":workspaceSlug/projects/:projectId/summary",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/summary/page.tsx"
          ),
        ]),

        // Project Archives - Issues (Variance has no Cycles or Modules)
        // Project Archives - Issues - List
        layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(list)/layout.tsx", [
          route(
            ":workspaceSlug/projects/:projectId/archives/issues",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(list)/page.tsx"
          ),
        ]),

        // Project Archives - Issues - Detail
        layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/layout.tsx", [
          route(
            ":workspaceSlug/projects/:projectId/archives/issues/:archivedIssueId",
            "./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/archives/issues/(detail)/[archivedIssueId]/page.tsx"
          ),
        ]),
      ]),

      // ====================================================================
      // SETTINGS SECTION
      // ====================================================================
      layout("./(all)/[workspaceSlug]/(settings)/layout.tsx", [
        // --------------------------------------------------------------------
        // WORKSPACE SETTINGS
        // --------------------------------------------------------------------

        layout("./(all)/[workspaceSlug]/(settings)/settings/(workspace)/layout.tsx", [
          route(":workspaceSlug/settings", "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/page.tsx"),
          route(
            ":workspaceSlug/settings/members",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/members/page.tsx"
          ),
          route(
            ":workspaceSlug/settings/access-control",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/access-control/page.tsx"
          ),
          route(
            ":workspaceSlug/settings/welcome-screen",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/welcome-screen/page.tsx"
          ),
          route(
            ":workspaceSlug/settings/exports",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/exports/page.tsx"
          ),
          route(
            ":workspaceSlug/settings/webhooks",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/page.tsx"
          ),
          route(
            ":workspaceSlug/settings/webhooks/:webhookId",
            "./(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/[webhookId]/page.tsx"
          ),
        ]),

        // --------------------------------------------------------------------
        // PROJECT SETTINGS
        // --------------------------------------------------------------------

        layout("./(all)/[workspaceSlug]/(settings)/settings/projects/layout.tsx", [
          // No Projects available page
          route(":workspaceSlug/settings/projects", "./(all)/[workspaceSlug]/(settings)/settings/projects/page.tsx"),
          layout("./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/layout.tsx", [
            // Project Settings
            route(
              ":workspaceSlug/settings/projects/:projectId",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/page.tsx"
            ),
            // Project Members
            route(
              ":workspaceSlug/settings/projects/:projectId/members",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/members/page.tsx"
            ),
            // Project Access (role-based access: owning teams, shares)
            route(
              ":workspaceSlug/settings/projects/:projectId/access",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/access/page.tsx"
            ),
            // Project Features (Cycles, Modules, Views, Pages and Intake removed: their old links open General)
            route(
              ":workspaceSlug/settings/projects/:projectId/features/cycles",
              "./routes/redirects/core/project-feature-settings.tsx",
              { id: "project-feature-settings-cycles" }
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/modules",
              "./routes/redirects/core/project-feature-settings.tsx",
              { id: "project-feature-settings-modules" }
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/views",
              "./routes/redirects/core/project-feature-settings.tsx",
              { id: "project-feature-settings-views" }
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/pages",
              "./routes/redirects/core/project-feature-settings.tsx",
              { id: "project-feature-settings-pages" }
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/intake",
              "./routes/redirects/core/project-feature-settings.tsx",
              { id: "project-feature-settings-intake" }
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/time-tracking",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/features/time-tracking/page.tsx"
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/milestones",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/features/milestones/page.tsx"
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/task-details",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/features/task-details/page.tsx"
            ),
            // Project States
            route(
              ":workspaceSlug/settings/projects/:projectId/states",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/states/page.tsx"
            ),
            // Project Labels
            route(
              ":workspaceSlug/settings/projects/:projectId/labels",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/labels/page.tsx"
            ),
            // Project Estimates
            route(
              ":workspaceSlug/settings/projects/:projectId/estimates",
              "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/estimates/page.tsx"
            ),
            // Project Automations
            layout("./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/automations/layout.tsx", [
              route(
                ":workspaceSlug/settings/projects/:projectId/automations",
                "./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/automations/page.tsx"
              ),
            ]),
          ]),
        ]),
      ]),
    ]),
    // ======================================================================
    // STANDALONE ROUTES (outside workspace context)
    // ======================================================================

    // --------------------------------------------------------------------
    // PROFILE SETTINGS
    // --------------------------------------------------------------------

    layout("./(all)/settings/profile/layout.tsx", [
      route("settings/profile/:profileTabId", "./(all)/settings/profile/[profileTabId]/page.tsx"),
    ]),
  ]),

  // ========================================================================
  // REDIRECT ROUTES
  // ========================================================================
  // Legacy URL redirects for backward compatibility

  // --------------------------------------------------------------------
  // REDIRECT ROUTES
  // --------------------------------------------------------------------

  // Project settings redirect: /:workspaceSlug/projects/:projectId/settings/:path*
  // → /:workspaceSlug/settings/projects/:projectId/:path*
  route(":workspaceSlug/projects/:projectId/settings/*", "routes/redirects/core/project-settings.tsx"),

  // Analytics redirect: /:workspaceSlug/analytics → /:workspaceSlug/analytics/overview
  route(":workspaceSlug/analytics", "routes/redirects/core/analytics.tsx"),

  // Reports redirect: /:workspaceSlug/reports → /:workspaceSlug/reports/project-wise
  route(":workspaceSlug/reports", "routes/redirects/core/reports.tsx"),

  // API tokens redirect: /:workspaceSlug/settings/api-tokens
  // → /settings/profile/general (Personal Access Tokens were removed)
  route(":workspaceSlug/settings/api-tokens", "routes/redirects/core/api-tokens.tsx"),

  // Worklogs redirect: /:workspaceSlug/projects/:projectId/worklogs → the project's Timesheet
  route(":workspaceSlug/projects/:projectId/worklogs", "routes/redirects/core/project-worklogs.tsx"),

  // Sign-up redirects
  route("accounts/sign-up", "routes/redirects/core/accounts-signup.tsx"),

  // Sign-in redirects (all redirect to home page)
  route("sign-in", "routes/redirects/core/sign-in.tsx"),
  route("signin", "routes/redirects/core/signin.tsx"),
  route("login", "routes/redirects/core/login.tsx"),

  // Register redirect
  route("register", "routes/redirects/core/register.tsx"),

  // Profile settings redirects
  route("profile/*", "routes/redirects/core/profile-settings.tsx"),

  // Account settings redirects
  route(":workspaceSlug/settings/account/*", "routes/redirects/core/workspace-account-settings.tsx"),
] satisfies RouteConfig;
