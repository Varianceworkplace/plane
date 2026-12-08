# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Sign in with Workplace, for the AI assistant (the company's MCP server, plane-mcp-server's PlaneOAuthProvider).

A minimal OAuth 2.0 authorization server (RFC 6749, authorization code grant) with PKCE (RFC 7636, S256 only) and a
single client, the MCP server, configured with MCP_OAUTH_CLIENT_ID, MCP_OAUTH_CLIENT_SECRET and
MCP_OAUTH_REDIRECT_URIS. Off (404) unless all three are set.

  1. The MCP server sends the person's browser to /auth/o/authorize-app/ (response_type=code, client_id,
     redirect_uri, state, code_challenge, code_challenge_method=S256).
  2. Not signed in: they sign in to Workplace as usual (any sign-in method) and come back to this page.
  3. They see who they are signed in as and which workspace, and press Allow or Deny.
  4. Allow sends them back to the MCP server with a one-time code, good for five minutes.
  5. The MCP server swaps the code at /auth/o/token/ (client secret and PKCE verifier) for an API token of that
     person in that workspace, valid MCP_OAUTH_TOKEN_DAYS days. The AI then acts as them, with exactly their access:
     the token is checked like any other (plane.api.middleware.api_authentication), so it stops working at once
     when they are disabled.

/auth/o/connections/ lists the person's AI connections (tokens made here) and disconnects them.
"""

# Python imports
import base64
import hashlib
import hmac
import secrets
import uuid
from datetime import timedelta
from urllib.parse import parse_qsl, unquote_plus, urlencode, urlsplit, urlunsplit

# Django imports
from django.conf import settings
from django.core.cache import cache
from django.http import Http404, HttpResponseRedirect, JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt

# Module imports
from plane.db.models import APIToken, User, Workspace, WorkspaceMember
from plane.utils.host import base_host
from plane.utils.path_validator import get_safe_redirect_url

AUTHORIZE_PATH = "/auth/o/authorize-app/"
CONNECTIONS_PATH = "/auth/o/connections/"

# How long the person has to sign in and decide, and how long the MCP server has to swap the code
PENDING_TTL = 30 * 60
CODE_TTL = 5 * 60
MAX_STATE_LENGTH = 2048

# Every token made here has this description prefix, so the connections page lists them and nothing else
TOKEN_DESCRIPTION_PREFIX = "AI connection (Sign in with Workplace)"


def oauth_enabled():
    return bool(settings.MCP_OAUTH_CLIENT_ID and settings.MCP_OAUTH_CLIENT_SECRET and settings.MCP_OAUTH_REDIRECT_URIS)


def _same(given, expected):
    return bool(given) and hmac.compare_digest(str(given).encode(), str(expected).encode())


def _hashed(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _pending_key(request_id):
    return f"oauth:mcp:pending:{_hashed(request_id)}"


def _code_key(code):
    return f"oauth:mcp:code:{_hashed(code)}"


def _with_params(uri, **params):
    """`uri` with `params` added to its query string (None values left out)."""
    parts = urlsplit(uri)
    query = parse_qsl(parts.query, keep_blank_values=True) + [(k, v) for k, v in params.items() if v is not None]
    return urlunsplit(parts._replace(query=urlencode(query)))


def _pkce_matches(verifier, challenge):
    if not verifier or not 43 <= len(verifier) <= 128:
        return False
    digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return hmac.compare_digest(digest, challenge)


def _workspaces_of(user):
    return Workspace.objects.filter(
        workspace_member__member=user, workspace_member__is_active=True, deleted_at__isnull=True
    ).order_by("created_at")


def _error_page(request, message, status=400):
    return render(
        request,
        "oauth/message.html",
        {"title": "Can't connect", "message": message, "app_name": settings.MCP_OAUTH_APP_NAME},
        status=status,
    )


def _sign_in_redirect(request, next_path):
    return HttpResponseRedirect(get_safe_redirect_url(base_url=base_host(request=request, is_app=True), next_path=next_path))


def _ai_tokens(user):
    return APIToken.objects.filter(
        user=user,
        is_active=True,
        description__startswith=TOKEN_DESCRIPTION_PREFIX,
    ).order_by("-created_at")


def parse_authorize_request(request):
    """Returns (pending, error_response): the checked authorization request, or what to answer instead.

    Until client_id and redirect_uri are known good, errors are shown here and never sent to the redirect URI
    (RFC 6749 4.1.2.1); after that they go back to the client."""
    params = request.GET
    if not _same(params.get("client_id"), settings.MCP_OAUTH_CLIENT_ID):
        return None, _error_page(request, "This app isn't registered with Workplace.")
    redirect_uri = params.get("redirect_uri", "")
    if redirect_uri not in settings.MCP_OAUTH_REDIRECT_URIS:
        return None, _error_page(request, "This app's return address isn't registered with Workplace.")
    state = params.get("state")
    if state is not None and len(state) > MAX_STATE_LENGTH:
        return None, _error_page(request, "The sign-in request is too long.")

    def client_error(error, description):
        return None, HttpResponseRedirect(
            _with_params(redirect_uri, error=error, error_description=description, state=state)
        )

    if params.get("response_type") != "code":
        return client_error("unsupported_response_type", "Only response_type=code is supported.")
    challenge = params.get("code_challenge", "")
    if not challenge or params.get("code_challenge_method") != "S256" or not 43 <= len(challenge) <= 128:
        return client_error("invalid_request", "PKCE with code_challenge_method=S256 is required.")
    return {
        "redirect_uri": redirect_uri,
        "state": state,
        "code_challenge": challenge,
        "scope": params.get("scope", "read write"),
    }, None


@method_decorator(never_cache, name="dispatch")
class OAuthAuthorizeEndpoint(View):
    """Steps 1-4: sign in, then Allow or Deny."""

    http_method_names = ["get", "post"]

    def render_consent(self, request, request_id, error=None):
        user = request.user
        return render(
            request,
            "oauth/authorize.html",
            {
                "app_name": settings.MCP_OAUTH_APP_NAME,
                "request_id": request_id,
                "user_name": f"{user.first_name or ''} {user.last_name or ''}".strip() or user.display_name,
                "user_email": user.email,
                "workspaces": list(_workspaces_of(user)),
                "token_days": settings.MCP_OAUTH_TOKEN_DAYS,
                "connections_path": CONNECTIONS_PATH,
                "error": error,
            },
            status=400 if error else 200,
        )

    def get(self, request):
        if not oauth_enabled():
            raise Http404
        request_id = request.GET.get("request")
        if request_id:
            if not cache.get(_pending_key(request_id)):
                return _error_page(request, "This sign-in link has expired. Go back to your AI app and connect again.")
        else:
            pending, error = parse_authorize_request(request)
            if error:
                return error
            request_id = secrets.token_urlsafe(24)
            cache.set(_pending_key(request_id), pending, PENDING_TTL)

        if not request.user.is_authenticated:
            # sign in as usual, then back here (a short path: the request itself waits in the cache)
            return _sign_in_redirect(request, f"{AUTHORIZE_PATH}?request={request_id}")
        return self.render_consent(request, request_id)

    def post(self, request):
        if not oauth_enabled():
            raise Http404
        request_id = request.POST.get("request", "")
        key = _pending_key(request_id)
        pending = cache.get(key) if request_id else None
        if not pending:
            return _error_page(request, "This sign-in link has expired. Go back to your AI app and connect again.")
        if not request.user.is_authenticated:
            return _sign_in_redirect(request, f"{AUTHORIZE_PATH}?request={request_id}")

        if request.POST.get("decision") != "allow":
            cache.delete(key)
            return HttpResponseRedirect(
                _with_params(
                    pending["redirect_uri"],
                    error="access_denied",
                    error_description="The person declined.",
                    state=pending["state"],
                )
            )

        workspace = _workspaces_of(request.user).filter(slug=request.POST.get("workspace", "")).first()
        if workspace is None:
            return self.render_consent(request, request_id, error="Pick the workspace the AI should work in.")

        # one decision per request: a second Allow (back button, double click) finds nothing
        if not cache.delete(key):
            return _error_page(request, "This sign-in link has already been used. Go back to your AI app.")
        code = secrets.token_urlsafe(32)
        cache.set(
            _code_key(code),
            {
                "user_id": str(request.user.id),
                "workspace_id": str(workspace.id),
                "redirect_uri": pending["redirect_uri"],
                "code_challenge": pending["code_challenge"],
                "scope": pending["scope"],
            },
            CODE_TTL,
        )
        return HttpResponseRedirect(_with_params(pending["redirect_uri"], code=code, state=pending["state"]))


def _client_credentials(request):
    """(client_id, client_secret) from HTTP Basic (client_secret_basic) or the form body (client_secret_post)."""
    header = request.META.get("HTTP_AUTHORIZATION", "")
    if header.lower().startswith("basic "):
        try:
            decoded = base64.b64decode(header[6:].strip()).decode()
        except (ValueError, UnicodeDecodeError):
            return None, None
        client_id, _, client_secret = decoded.partition(":")
        return unquote_plus(client_id), unquote_plus(client_secret)
    return request.POST.get("client_id"), request.POST.get("client_secret")


def _token_error(error, description, status=400):
    response = JsonResponse({"error": error, "error_description": description}, status=status)
    response["Cache-Control"] = "no-store"
    if status == 401:
        response["WWW-Authenticate"] = 'Basic realm="workplace"'
    return response


@method_decorator(csrf_exempt, name="dispatch")
class OAuthTokenEndpoint(View):
    """Step 5: the MCP server swaps a code for an API token (server to server)."""

    http_method_names = ["post"]

    def post(self, request):
        if not oauth_enabled():
            raise Http404
        client_id, client_secret = _client_credentials(request)
        if not (
            _same(client_id, settings.MCP_OAUTH_CLIENT_ID) and _same(client_secret, settings.MCP_OAUTH_CLIENT_SECRET)
        ):
            return _token_error("invalid_client", "Client authentication failed.", status=401)
        if request.POST.get("grant_type") != "authorization_code":
            return _token_error("unsupported_grant_type", "Only the authorization_code grant is supported.")

        code = request.POST.get("code", "")
        key = _code_key(code)
        grant = cache.get(key) if code else None
        # used once: whoever deletes it first gets the token
        if not grant or not cache.delete(key):
            return _token_error("invalid_grant", "The code is invalid, used or expired.")
        if request.POST.get("redirect_uri") != grant["redirect_uri"]:
            return _token_error("invalid_grant", "redirect_uri doesn't match the authorization request.")
        if not _pkce_matches(request.POST.get("code_verifier", ""), grant["code_challenge"]):
            return _token_error("invalid_grant", "The PKCE code_verifier doesn't match.")

        user = User.objects.filter(pk=grant["user_id"], is_active=True).first()
        if user is None or not WorkspaceMember.objects.filter(
            member=user, workspace_id=grant["workspace_id"], is_active=True
        ).exists():
            return _token_error("invalid_grant", "The person can no longer use this workspace.")

        days = settings.MCP_OAUTH_TOKEN_DAYS
        now = timezone.now()
        token = APIToken.objects.create(
            user=user,
            workspace_id=grant["workspace_id"],
            label=settings.MCP_OAUTH_APP_NAME[:255],
            description=f"{TOKEN_DESCRIPTION_PREFIX}, connected on {now:%Y-%m-%d}",
            expired_at=now + timedelta(days=days),
            user_type=0,
        )
        response = JsonResponse(
            {
                "access_token": token.token,
                "token_type": "Bearer",
                "expires_in": days * 24 * 60 * 60,
                "scope": grant["scope"],
            }
        )
        response["Cache-Control"] = "no-store"
        response["Pragma"] = "no-cache"
        return response


@method_decorator(never_cache, name="dispatch")
class OAuthConnectionsEndpoint(View):
    """The person's AI connections (tokens made by Sign in with Workplace): see them, disconnect one or all."""

    http_method_names = ["get", "post"]

    def get(self, request):
        if not oauth_enabled():
            raise Http404
        if not request.user.is_authenticated:
            return _sign_in_redirect(request, CONNECTIONS_PATH)
        now = timezone.now()
        connections = [
            {
                "id": str(token.id),
                "label": token.label,
                "workspace": token.workspace.name if token.workspace else "",
                "created_at": token.created_at,
                "last_used": token.last_used,
                "expired_at": token.expired_at,
                "expired": bool(token.expired_at and token.expired_at <= now),
            }
            for token in _ai_tokens(request.user).select_related("workspace")
        ]
        return render(
            request,
            "oauth/connections.html",
            {"app_name": settings.MCP_OAUTH_APP_NAME, "connections": connections},
        )

    def post(self, request):
        if not oauth_enabled():
            raise Http404
        if not request.user.is_authenticated:
            return _sign_in_redirect(request, CONNECTIONS_PATH)
        tokens = _ai_tokens(request.user)
        which = request.POST.get("connection", "")
        if which != "all":
            try:
                tokens = tokens.filter(pk=uuid.UUID(which))
            except ValueError:
                tokens = tokens.none()
        tokens.update(is_active=False, updated_at=timezone.now())
        return HttpResponseRedirect(CONNECTIONS_PATH)
