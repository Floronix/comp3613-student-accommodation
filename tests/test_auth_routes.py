"""Defensive integration coverage for the scenario API boundary."""

import pytest

API_ROUTES = [
    (
        "post",
        "/api/landlord/listings",
        {
            "title": "Route Guard Flat",
            "area": "st_augustine",
            "price": 1800,
            "amenities": "wifi",
            "contact_phone": "555-0199",
            "contact_email": "landlord@example.com",
        },
    ),
    ("get", "/api/landlord/listings", None),
    ("post", "/api/listings/1/transition", {"action": "verify"}),
    ("patch", "/api/landlord/listings/1", {"contact_phone": "555-0199"}),
    ("delete", "/api/landlord/listings/1", None),
    ("get", "/api/student/listings", None),
    ("get", "/api/student/listings/1", None),
    ("get", "/api/admin/listings", None),
    (
        "post",
        "/api/student/messages",
        {"listing_id": 1, "body": "Is this available?"},
    ),
]


def _request(client, method, path, payload=None, headers=None):
    kwargs = {}
    if payload is not None:
        kwargs["json"] = payload
    if headers is not None:
        kwargs["headers"] = headers
    return getattr(client, method)(path, **kwargs)


def test_every_scenario_route_requires_a_user_id(client):
    for method, path, payload in API_ROUTES:
        response = _request(client, method, path, payload)
        assert response.status_code == 401, f"{method.upper()} {path} accepted no identity"


def test_every_scenario_route_rejects_a_non_integer_user_id(client):
    for method, path, payload in API_ROUTES:
        response = _request(
            client,
            method,
            path,
            payload,
            headers={"X-User-Id": "not-a-number"},
        )
        assert response.status_code == 400, f"{method.upper()} {path} accepted an invalid identity"
        assert response.json()["detail"] == "X-User-Id must be int"


@pytest.mark.parametrize("method", ["patch", "delete"])
def test_students_cannot_edit_or_delete_listings(
    client, student, listing, admin, method
):
    target = listing["Pending Unit"]
    path = f"/api/landlord/listings/{target['id']}"

    if method == "patch":
        response = client.patch(
            path,
            headers=student,
            json={"contact_phone": "555-9999"},
        )
    else:
        response = client.delete(path, headers=student)

    assert response.status_code == 403
    assert response.json()["detail"] == "landlords only"

    remaining = client.get("/api/admin/listings", headers=admin).json()["listings"]
    unchanged = next(row for row in remaining if row["id"] == target["id"])
    assert unchanged["contact_phone"] == target["contact_phone"]


@pytest.mark.parametrize(
    "payload",
    [{}, {"email": "student@example.com"}, {"password": "stud-dev"}],
)
def test_login_rejects_incomplete_credentials(client, payload):
    response = client.post("/api/auth/login", json=payload)

    assert response.status_code == 422
    assert response.json()["detail"]


def test_transition_rejects_non_integer_listing_id(client, admin):
    response = client.post(
        "/api/listings/not-an-integer/transition",
        headers=admin,
        json={"action": "verify"},
    )

    assert response.status_code == 422


def test_api_accepts_authenticated_cookie_without_x_user_id(client):
    login = client.post(
        "/login",
        data={"username": "student", "password": "stud-dev"},
        follow_redirects=False,
    )
    assert login.status_code == 303

    response = client.get("/api/student/listings")

    assert response.status_code == 200
    assert "listings" in response.json()


def test_cookie_identity_takes_precedence_over_x_user_id(client):
    login = client.post(
        "/login",
        data={"username": "student", "password": "stud-dev"},
        follow_redirects=False,
    )
    assert login.status_code == 303

    response = client.get(
        "/api/admin/listings",
        headers={"X-User-Id": "1"},
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "admin only"


def test_invalid_cookie_does_not_fallback_to_x_user_id(client):
    client.cookies.set("access_token", "invalid-token")

    response = client.get(
        "/api/student/listings",
        headers={"X-User-Id": "2"},
    )

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("username", "password", "path", "modal_id"),
    [
        ("student", "stud-dev", "/app", "listingModal"),
        ("landlord", "land-dev", "/app", "listingFormModal"),
        ("admin", "admin-dev", "/admin", "listingModal"),
    ],
)
def test_dashboard_dialogs_render_outside_animated_main(
    client, username, password, path, modal_id
):
    login_response = client.post(
        "/login",
        data={"username": username, "password": password},
        follow_redirects=False,
    )
    assert login_response.status_code == 303

    response = client.get(path)

    assert response.status_code == 200
    assert f'id="{modal_id}"' in response.text
    assert response.text.index("</main>") < response.text.index(f'id="{modal_id}"')


def test_dashboard_for_user_without_student_or_landlord_role(client):
    client.post(
        "/register",
        data={"username": "newbie", "email": "newbie@example.com", "password": "pass-dev"},
        follow_redirects=False,
    )
    client.post(
        "/login",
        data={"username": "newbie", "password": "pass-dev"},
        follow_redirects=False,
    )

    response = client.get("/app")

    assert response.status_code == 200
    assert "Landlord dashboard" not in response.text
    assert "Nothing to show yet" in response.text


def test_admin_visiting_user_dashboard_is_sent_to_admin_dashboard(client):
    client.post(
        "/login",
        data={"username": "admin", "password": "admin-dev"},
        follow_redirects=False,
    )

    response = client.get("/app", follow_redirects=False)

    assert response.status_code == 303
    assert response.headers["location"].endswith("/admin")


def test_student_visiting_admin_page_gets_access_denied_page(client):
    client.post(
        "/login",
        data={"username": "student", "password": "stud-dev"},
        follow_redirects=False,
    )

    response = client.get("/admin")

    assert response.status_code == 403
    assert "permission to view this page" in response.text
    assert 'href="http://testserver/app"' in response.text
