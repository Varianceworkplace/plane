# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Variance: the welcome screen straight after sign-in.

When someone signs in to the app and a welcome screen is due where they land, user_login leaves a hint on the request
(plane.app.views.workspace.welcome_screen.welcome_screen_hint). This sets it as a short-lived cookie on the response
(the redirect into the app), which the app's HTML reads before anything else loads: it paints the welcome's first
frame at once, so no loading or dashboard screen shows in between, and the welcome takes over when the app is ready.
The page deletes it after reading. It holds only "<design>|<workspace slug>".
"""

from django.conf import settings

WELCOME_SCREEN_COOKIE = "variance-welcome"
# long enough for the redirect and the page to load, short enough not to colour a later visit
WELCOME_SCREEN_COOKIE_AGE = 60


class WelcomeScreenHintMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        hint = getattr(request, "welcome_screen_hint", None)
        if hint:
            # readable by the page (not HttpOnly) and host-only, so the page can delete it after reading
            response.set_cookie(
                WELCOME_SCREEN_COOKIE,
                hint,
                max_age=WELCOME_SCREEN_COOKIE_AGE,
                path="/",
                secure=settings.SESSION_COOKIE_SECURE,
                httponly=False,
                samesite="Lax",
            )
        return response
