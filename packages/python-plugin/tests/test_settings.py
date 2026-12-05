from __future__ import annotations

import re
from pathlib import Path

import pytest

from flake8_error_visibility.settings import ConfigError, build_settings, settings_for
from tests.conftest import Project


def test_defaults(tmp_path: Path) -> None:
    settings = build_settings({}, tmp_path)
    assert settings.loggers == {"logger", "log", "logging"}
    assert "exception" in settings.log_methods
    assert settings.rules == {}
    assert (settings.select, settings.ignore) == ((), ())


def test_loggers_are_normalized(tmp_path: Path) -> None:
    settings = build_settings({"loggers": ["_Audit"], "log_methods": ["record"]}, tmp_path)
    assert settings.loggers == {"audit"}
    assert settings.log_methods == {"record"}


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        ({"unknown": 1}, "unknown key(s): unknown"),
        ({"loggers": "logger"}, "loggers must be a list of strings"),
        ({"log_methods": [1]}, "log_methods must be a list of strings"),
        ({"rules": []}, "rules must be a table"),
        ({"rules": {"no-empty-catch": 1}}, "rules.no-empty-catch must be a table"),
        ({"select": "ERV"}, "select must be a list of strings"),
    ],
)
def test_config_errors(tmp_path: Path, raw: dict[str, object], message: str) -> None:
    with pytest.raises(ConfigError, match=re.escape(message)):
        build_settings(raw, tmp_path)


def test_settings_for_reads_the_nearest_pyproject(project: Project) -> None:
    project.configure('loggers = ["audit"]')
    settings = settings_for(project.write("src/app/x.py"))
    assert settings.project_root == project.root.resolve()
    assert settings.loggers == {"audit"}


def test_invalid_toml_is_a_config_problem(project: Project) -> None:
    (project.root / "pyproject.toml").write_text("[tool.error-visibility\n", encoding="utf-8")
    project._clear()
    path = project.root / "src/app/x.py"
    path.write_text("", encoding="utf-8")
    from flake8_error_visibility.cli import lint_file

    assert [p.code for p in lint_file(path, [], [])] == ["ERV000"]


def test_unknown_rule_option_is_a_config_problem(project: Project) -> None:
    project.configure("rules.no-empty-catch.colour = 1")
    problems = project.problems("")
    assert [p.code for p in problems] == ["ERV000"]
    assert "unknown option(s): colour" in problems[0].message
    assert "Allowed: allowed_types" in problems[0].message


def test_rule_without_options(project: Project) -> None:
    project.configure("rules.log-error-object.colour = 1")
    assert "Allowed: none" in project.problems("")[0].message


def test_wrong_list_option_type(project: Project) -> None:
    project.configure("rules.no-generic-error.generic_errors = [1]")
    problems = project.problems("")
    assert "generic_errors must be a list of strings" in problems[0].message


def test_no_pyproject_uses_the_working_directory(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from flake8_error_visibility import settings as settings_module

    settings_module.clear_caches()
    monkeypatch.chdir(tmp_path)
    nowhere = tmp_path / "no-project"
    nowhere.mkdir()
    monkeypatch.setattr(settings_module, "_find_pyproject", lambda _directory: None)
    assert settings_for(nowhere / "a.py").project_root == tmp_path.resolve()
