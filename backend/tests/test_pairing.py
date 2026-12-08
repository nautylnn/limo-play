from fastapi.testclient import TestClient

from app.main import app


def test_private_lan_pairing_page_points_to_the_same_origin():
    response = TestClient(app, base_url="http://192.168.1.103:8000").get("/pair")
    assert response.status_code == 200
    assert 'href="limoplay://pair?server=http%3A%2F%2F192.168.1.103%3A8000"' in response.text
    assert response.headers["cache-control"] == "no-store"


def test_pairing_restricts_cleartext_hosts_and_ports():
    for address in ("http://testserver:8000", "http://8.8.8.8:8000", "http://192.168.1.103:80"):
        assert TestClient(app, base_url=address).get("/pair").status_code == 400

    response = TestClient(app, base_url="https://limo.example").get("/pair")
    assert response.status_code == 200
    assert 'href="limoplay://pair?server=https%3A%2F%2Flimo.example"' in response.text
