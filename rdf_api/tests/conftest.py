import pytest

from rdf_api.app import create_app


@pytest.fixture
def client():
    return create_app({"TESTING": True}).test_client()
