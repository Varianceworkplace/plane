/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { redirect } from "react-router";

// Cycles, Modules, Views, Pages and Intake were removed from Variance's project settings: an old link to one of them
// opens the project's General settings instead
export const clientLoader = ({ params }: { params: Record<string, string | undefined> }) => {
  throw redirect(`/${params.workspaceSlug}/settings/projects/${params.projectId}/`);
};

export default function ProjectFeatureSettingsRedirect() {
  return null;
}
