import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import events
from app.main import app


def test_catalog_filter_and_details():
    with TestClient(app) as client:
        result = client.get('/api/v2/events').json()
        assert len(result['events']) == 3
        assert result['automaticLiveDetection'] is False
        dota = client.get('/api/v2/events?game=dota2').json()['events']
        assert len(dota) == 1 and dota[0]['status'] == 'unknown'
        assert all(s['status'] == 'unverified' for s in dota[0]['sources'])
        replays = client.get('/api/v2/events?game=lol&status=replay&q=day%201').json()['events']
        assert len(replays) == 1
        assert client.get('/api/v2/events?status=live').json()['events'] == []
        assert client.get('/api/v2/events/worlds-2025-swiss-day1').status_code == 200
        assert client.get('/api/v2/events/absent').status_code == 404
        assert client.get('/api/v2/events?game=not-supported').status_code == 422


def test_live_and_schedule_assertions_expire():
    item = events.load_catalog()[0]
    now = datetime.now(timezone.utc)
    item.status = 'live'; item.checkedAt = now - timedelta(minutes=16)
    item.sources[0].status = 'live'; item.sources[0].checkedAt = item.checkedAt
    output = events.public_event(item)
    assert output['status'] == 'unknown' and output['sources'][0]['status'] == 'unverified'
    item.checkedAt = now
    assert events.public_event(item)['status'] == 'live'
    item.status = 'upcoming'; item.startsAt = now - timedelta(seconds=1)
    assert events.public_event(item)['status'] == 'unknown'


def test_invalid_targets_or_unsubstantiated_status_rejected():
    data = events.load_catalog()[0].model_dump(mode='json')
    data['sources'][0]['target'] = '../bad?autoplay=true'
    with pytest.raises(ValidationError): events.Event.model_validate(data)
    data = events.load_catalog()[0].model_dump(mode='json'); data['status'] = 'live'
    with pytest.raises(ValidationError): events.Event.model_validate(data)
    data = events.load_catalog()[0].model_dump(mode='json'); data['sources'][0]['status'] = 'live'
    with pytest.raises(ValidationError): events.Event.model_validate(data)


def test_invalid_catalog_returns_recoverable_503(tmp_path, monkeypatch):
    path = tmp_path / 'events.json'; path.write_text('{broken', encoding='utf-8')
    monkeypatch.setattr(events, 'CATALOG_PATH', path)
    with TestClient(app) as client:
        assert client.get('/api/v2/events').status_code == 503


def test_catalog_reloads_and_duplicate_ids_rejected(tmp_path, monkeypatch):
    first = events.load_catalog()[0].model_dump(mode='json')
    path = tmp_path / 'events.json'
    path.write_text(json.dumps({'events': [first]}), encoding='utf-8')
    monkeypatch.setattr(events, 'CATALOG_PATH', path)
    with TestClient(app) as client:
        assert len(client.get('/api/v2/events').json()['events']) == 1
        path.write_text(json.dumps({'events': [first, first]}), encoding='utf-8')
        assert client.get('/api/v2/events').status_code == 503
