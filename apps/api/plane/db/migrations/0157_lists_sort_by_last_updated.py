# Lists show the latest-modified records first (user's request, 3 Dec 2026): everyone's saved sort that's still the
# old default (Created date, "-created_at") becomes Last updated ("-updated_at"). A sort someone picked themselves
# (anything else) is kept. New memberships start with Last updated (the models' defaults).

from django.db import migrations

SWITCH = [
    # each person's list settings in a project, their project defaults, and their workspace views
    ("project_user_properties", "display_filters", "{order_by}"),
    ("project_members", "default_props", "{display_filters,order_by}"),
    ("workspace_user_properties", "display_filters", "{order_by}"),
]


def sql(table, column, path):
    return (
        f"UPDATE {table} SET {column} = jsonb_set({column}, '{path}', '\"-updated_at\"') "
        f"WHERE {column} #>> '{path}' = '-created_at'"
    )


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0156_ticket_required_approval"),
    ]

    operations = [migrations.RunSQL(sql(*item), migrations.RunSQL.noop) for item in SWITCH]
