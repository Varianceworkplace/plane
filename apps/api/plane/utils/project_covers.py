# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Project cover photos by the theme of a project's name (SuiteCRM, vTiger, a mobile app, AI, a server ...).

The photos ship with the web app (apps/web/public/covers/<group>-<n>.jpg, CC0 public domain, see credits.json there)
and a project's cover_image holds the path, "/covers/crm-3.jpg": the web app shows those from its own site
(helpers/cover-image.helper.ts), so the same value works locally and on production. Only the theme words are looked
at; nothing about a project leaves the server.
"""

import re

from django.db.models import Q

# group -> how many photos it has (apps/web/public/covers/<group>-1.jpg ... -<n>.jpg)
COVER_GROUPS = {
    "crm": 9,
    "cloud": 5,
    "mobile": 6,
    "ai": 5,
    "web": 6,
    "server": 6,
    "integration": 5,
    "testing": 4,
    "team": 5,
    "general": 13,
}

# (theme, photo group, words in the name), first match wins: the CRM products the company works on first
THEMES = [
    ("SuiteCRM / SugarCRM", "crm", r"suite ?crm|sugar"),
    ("vTiger", "crm", r"vtiger"),
    ("Salesforce", "cloud", r"salesforce|sfdc"),
    ("Other CRM", "crm", r"\bcrm\b|hubspot|zoho|odoo|dynamics"),
    ("Mobile app", "mobile", r"mobile|android|\bios\b|iphone|flutter|react native|\bapp\b"),
    ("AI / chatbot", "ai", r"\bai\b|gpt|llm|chat ?bot|openai|mistral|agent|machine learning"),
    ("Website / WordPress / e-commerce", "web", r"website|wordpress|\bwp\b|shopify|magento|woocommerce|landing|seo"),
    ("Server / DevOps / cloud", "server", r"server|aws|devops|hosting|linux|cloud|docker|migration"),
    ("Integration / API", "integration", r"integration|\bapi\b|webhook|sync|connector"),
    ("Testing / QA", "testing", r"test|\bqa\b"),
    ("Internal / training", "team", r"internal|training|intern|hr\b|recruit"),
]
GENERAL = ("No clear theme", "general")

_COMPILED = [(theme, group, re.compile(words, re.IGNORECASE)) for theme, group, words in THEMES]


def cover_theme(name):
    """(theme, photo group) for a project's name."""
    for theme, group, words in _COMPILED:
        if words.search(name or ""):
            return theme, group
    return GENERAL


def cover_path(group, number):
    return f"/covers/{group}-{number}.jpg"


def is_theme_cover(value):
    return bool(value) and value.startswith("/covers/")


def assign_covers(projects):
    """{project id: cover path} for `projects` (objects with id, name, created_at). Within a photo group the photos
    take turns in the order the projects were created, so cards next to each other on All Projects differ."""
    by_group = {}
    for project in sorted(projects, key=lambda p: (p.created_at, str(p.id))):
        by_group.setdefault(cover_theme(project.name)[1], []).append(project)
    covers = {}
    for group, members in by_group.items():
        for index, project in enumerate(members):
            covers[project.id] = cover_path(group, index % COVER_GROUPS[group] + 1)
    return covers


def assign_covers_by_workspace(projects):
    """assign_covers, workspace by workspace (objects with workspace_id too): each workspace's projects take turns
    on their own, so one workspace's covers don't depend on another's."""
    by_workspace = {}
    for project in projects:
        by_workspace.setdefault(project.workspace_id, []).append(project)
    covers = {}
    for members in by_workspace.values():
        covers.update(assign_covers(members))
    return covers


def without_cover_q():
    """Projects with no cover at all: none picked or uploaded in the app, no photo set here."""
    return (Q(cover_image__isnull=True) | Q(cover_image="")) & Q(cover_image_asset__isnull=True)


def fill_empty_covers(project_model):
    """Gives every project without a cover its theme photo; returns how many. Takes the model class, so the data
    migration (db 0151) can pass its historical one. Only cover_image is written (updated_at doesn't move)."""
    projects = list(
        project_model.objects.filter(is_ticket_project=False, deleted_at__isnull=True)
        .filter(without_cover_q())
        .only("id", "name", "created_at", "workspace_id")
    )
    covers = assign_covers_by_workspace(projects)
    for project in projects:
        project.cover_image = covers[project.id]
    project_model.objects.bulk_update(projects, ["cover_image"], batch_size=500)
    return len(projects)


def clear_theme_covers(project_model):
    """Undoes fill_empty_covers: the photos set here go, any other cover stays."""
    return project_model.objects.filter(cover_image__startswith="/covers/", cover_image_asset__isnull=True).update(
        cover_image=None
    )
