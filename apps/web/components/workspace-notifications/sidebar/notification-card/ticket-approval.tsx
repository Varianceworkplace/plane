/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Row } from "@plane/blocks/layout";
import { cn, calculateTimeAgo, getFileURL } from "@plane/utils";
// hooks
import { useWorkspaceNotifications } from "@/hooks/store/notifications";
import { useNotification } from "@/hooks/store/notifications/use-notification";
import { useAppRouter } from "@/hooks/use-app-router";
// local imports
import { NotificationOption } from "./options";

type TProps = {
  workspaceSlug: string;
  notificationId: string;
};

/**
 * An Inbox notification that a ticket waits for the person's approval (a ticket created in Required Approval):
 * opens the ticket, where they approve or reject it. Read once they've decided.
 */
export const TicketApprovalNotificationItem = observer(function TicketApprovalNotificationItem(props: TProps) {
  const { workspaceSlug, notificationId } = props;
  // states
  const [isSnoozeStateModalOpen, setIsSnoozeStateModalOpen] = useState(false);
  const [customSnoozeModal, setCustomSnoozeModal] = useState(false);
  // hooks
  const router = useAppRouter();
  const { currentSelectedNotificationId, setCurrentSelectedNotificationId } = useWorkspaceNotifications();
  const { asJson: notification, markNotificationAsRead } = useNotification(notificationId);
  const triggeredBy = notification.triggered_by_details;

  const handleClick = async () => {
    if (isSnoozeStateModalOpen || customSnoozeModal) return;
    setCurrentSelectedNotificationId(notificationId);
    if (notification.read_at === null) await markNotificationAsRead(workspaceSlug).catch(console.error);
    if (notification.entity_identifier) router.push(`/${workspaceSlug}/tickets/${notification.entity_identifier}`);
  };

  if (!workspaceSlug || !notification?.id) return null;

  return (
    <Row
      className={cn(
        "group relative flex cursor-pointer items-center gap-2 border-b border-subtle py-4 transition-all",
        {
          "bg-layer-1/30": currentSelectedNotificationId === notification.id,
          "bg-accent-primary/5": notification.read_at === null,
        }
      )}
      onClick={() => void handleClick()}
    >
      {notification.read_at === null && (
        <div className="absolute top-[50%] left-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-primary" />
      )}

      <div className="relative flex w-full gap-2">
        <div className="relative flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-layer-1">
          {triggeredBy && (
            <Avatar
              alt={triggeredBy.display_name || triggeredBy.first_name}
              fallback={(triggeredBy.display_name || triggeredBy.first_name)?.[0]?.toUpperCase()}
              src={getFileURL(triggeredBy.avatar_url)}
              size="xl"
            />
          )}
        </div>

        <div className="-mt-2 w-full space-y-1">
          <div className="relative flex h-8 items-center gap-3">
            <div className="line-clamp-1 w-full truncate overflow-hidden text-body-xs-medium break-all whitespace-normal text-primary">
              {notification.title}
            </div>
            <NotificationOption
              workspaceSlug={workspaceSlug}
              notificationId={notification.id}
              isSnoozeStateModalOpen={isSnoozeStateModalOpen}
              setIsSnoozeStateModalOpen={setIsSnoozeStateModalOpen}
              customSnoozeModal={customSnoozeModal}
              setCustomSnoozeModal={setCustomSnoozeModal}
            />
          </div>

          <div className="relative flex items-center gap-3 text-caption-sm-regular text-secondary">
            <div className="line-clamp-1 w-full truncate overflow-hidden break-words whitespace-normal">
              {notification.read_at === null
                ? "Waiting for your approval. Click to open the ticket."
                : "Click to open the ticket."}
            </div>
            <p className="mt-auto flex-shrink-0 text-tertiary">
              {notification.created_at && calculateTimeAgo(notification.created_at)}
            </p>
          </div>
        </div>
      </div>
    </Row>
  );
});
