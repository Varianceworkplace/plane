/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { getAssetIdFromUrl, checkURLValidity } from "@plane/utils";
// plane ui
// helpers
// plane web components
import { CreateProjectForm } from "@/components/projects/create/root";
// plane web types
import type { TProject } from "@plane/types";
// hooks
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { FileService } from "@/services/file.service";
const fileService = new FileService();

type Props = {
  isOpen: boolean;
  onClose: () => void;
  setToFavorite?: boolean;
  workspaceSlug: string;
  data?: Partial<TProject>;
  templateId?: string;
};

export function CreateProjectModal(props: Props) {
  const { isOpen, onClose, setToFavorite = false, workspaceSlug, data, templateId } = props;
  // router
  const router = useAppRouter();

  // Variance has no Cycles, Modules, Views, Pages or Intake, so there's no feature step after creating: the form's
  // toast says the project was created, and the new project's task list opens (user's request, 7 Dec 2026)
  const handleNextStep = (projectId: string) => {
    if (!projectId) return;
    onClose();
    router.push(`/${workspaceSlug}/projects/${projectId}/issues`);
  };

  const handleCoverImageStatusUpdate = async (projectId: string, coverImage: string) => {
    if (!checkURLValidity(coverImage)) {
      await fileService.updateBulkProjectAssetsUploadStatus(workspaceSlug, projectId, projectId, {
        asset_ids: [getAssetIdFromUrl(coverImage)],
      });
    }
  };

  return (
    <Dialog
      open={isOpen}
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="xl">
        {/* CreateProjectForm scrolls its steps itself, between its title bar and its buttons (which stay in view) */}
        <div className="flex min-h-0 flex-1 flex-col">
          <CreateProjectForm
            setToFavorite={setToFavorite}
            workspaceSlug={workspaceSlug}
            onClose={onClose}
            updateCoverImageStatus={handleCoverImageStatusUpdate}
            handleNextStep={handleNextStep}
            data={data}
            templateId={templateId}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
