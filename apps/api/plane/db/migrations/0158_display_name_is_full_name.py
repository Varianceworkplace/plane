# People are shown by their full name everywhere (user's request, 3 Dec 2026): every account with a first or last
# name gets "First Last" as its display name (the Workplace import had put usernames there, e.g. "Ankitp"). From
# now on the User model keeps the two in step (plane.db.models.user.User.save). Accounts without a name keep theirs.

from django.db import migrations

FULL_NAME = "btrim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))"


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0157_lists_sort_by_last_updated"),
    ]

    operations = [
        migrations.RunSQL(
            f"UPDATE users SET display_name = left({FULL_NAME}, 255) "
            f"WHERE {FULL_NAME} <> '' AND display_name IS DISTINCT FROM left({FULL_NAME}, 255)",
            migrations.RunSQL.noop,
        )
    ]
