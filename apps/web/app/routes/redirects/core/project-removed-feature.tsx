/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { redirect } from "react-router";

// Cycles, Modules, Views, Pages and Intake were removed from Variance's projects (user's request, 7 Dec 2026): an old
// link to one of them, or to their archives, opens the project's task list instead
export const clientLoader = ({ params }: { params: Record<string, string | undefined> }) => {
  throw redirect(`/${params.workspaceSlug}/projects/${params.projectId}/issues/`);
};

export default function ProjectRemovedFeatureRedirect() {
  return null;
}
