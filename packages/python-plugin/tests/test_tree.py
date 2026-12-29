from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from flake8_error_visibility.tree.cli import main
from tests.conftest import Project

EXAMPLES = Path(__file__).parents[3] / "examples" / "python"
Json = dict[str, Any]
NO_SUCH_CALL = '{"from": "src/app/a.py#run", "line": 9, "to": "src/app/a.py#run", "why": ""}'


def graph(capsys: pytest.CaptureFixture[str], root: Path, *args: str) -> Json:
    capsys.readouterr()
    assert main([str(root), "--root", str(root), "--json", *args]) == 0
    found: Json = json.loads(capsys.readouterr().out)
    return found


def function(found: Json, name: str) -> Json:
    matches = [item for item in found["functions"] if item["name"] == name]
    assert len(matches) == 1, [item["name"] for item in found["functions"]]
    item: Json = matches[0]
    return item


def callees(found: Json, name: str) -> list[str]:
    return [to.split("#")[1] for call in function(found, name)["calls"] for to in call["to"]]


def page_data(path: Path) -> Json:
    match = re.search(
        r'<script type="application/json" id="error-tree-data">(.*?)</script>',
        path.read_text(encoding="utf-8"),
        re.DOTALL,
    )
    assert match
    data: Json = json.loads(match.group(1))
    return data


def test_example_service(capsys: pytest.CaptureFixture[str]) -> None:
    found = graph(capsys, EXAMPLES / "ordering-service")
    pay = function(found, "OrderService.pay")
    assert callees(found, "OrderService.pay") == ["OrderRepository.get", "PaymentClient.charge"]
    assert [call["guards"] for call in pay["calls"]] == [[], [0]]
    assert pay["tries"][0]["catches"] == [
        {
            "line": 31,
            "types": ["PaymentFailedError"],
            "logs": [32],
            "rethrows": [33],
            "uses": True,
            "filter": False,
        }
    ]
    charge = function(found, "PaymentClient.charge")
    assert charge["raises"] == [
        {
            "line": 23,
            "col": 13,
            "error": "PaymentFailedError",
            "text": "raise PaymentFailedError(order_id) from error",
            "guards": [],
            "in": [0, 0],
        }
    ]
    assert found["errors"]["PaymentFailedError"] == {"bases": ["AppError"]}
    assert callees(found, "__main__.py") == ["main"]


def test_every_violation_shows_its_rule(capsys: pytest.CaptureFixture[str]) -> None:
    found = graph(capsys, EXAMPLES / "ordering-service-violations")
    rules = {problem["rule"][:6] for item in found["functions"] for problem in item["problems"]}
    assert rules == {f"ERV00{code}" for code in range(1, 8)}
    remove = function(found, "remove_receipt")
    assert remove["tries"][0]["catches"][0]["types"] == ["OSError"]
    assert remove["tries"][0]["catches"][0]["uses"] is False


def test_resolves_calls_by_type(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/__init__.py", "from .store import Store\n")
    project.write(
        "src/app/store.py",
        """\
        class Base:
            def load(self):
                raise KeyError("x")

        class Store(Base):
            name: str
            def __init__(self):
                super().__init__()
            def load(self):
                return super().load()
            @classmethod
            def make(cls) -> "Store":
                return cls()

        class Cached(Store):
            def load(self): ...

        def make() -> Store | None: ...
        async def fetch() -> "Store": ...
        """,
    )
    project.write(
        "src/app/use.py",
        """\
        import json
        import app.store as store
        from typing import Optional, Annotated
        from app import Store
        from app import store as again

        class Service:
            shared: Store
            def __init__(self, given: Optional[Store], text: "Annotated[Store, 1]") -> None:
                self._given = given
                self._text: Store = text
            def by_field(self): self._given.load()
            def by_annotated_field(self): self._text.load()
            def by_class_field(self): self.shared.load()

        class Child(Service):
            def by_inherited_field(self): self._given.load()

        def by_constructor():
            local = Store()
            local.load()
        def by_return(): store.make().load()
        async def by_await(): (await again.fetch()).load()
        def by_annotation():
            local: Store = json.loads("")
            local.load()
        def by_closure(outer: Store):
            def inner():
                outer.load()
            inner()
        def external(data: dict): json.loads("").load(); data.load()
        def unknown(data, callback):
            data.load()
            callback()
            data.nothing()
        def loop(items):
            for item in items:
                item.load()
        def itself():
            x = x.y
            x.load()
        """,
    )
    found = graph(capsys, project.root)
    both = ["Store.load", "Cached.load"]
    for name in (
        "Service.by_field",
        "Service.by_annotated_field",
        "Service.by_class_field",
        "Child.by_inherited_field",
        "by_closure.inner",
        "by_annotation",
    ):
        assert callees(found, name) == both, name
    assert callees(found, "by_constructor") == ["Store.__init__", *both]
    assert callees(found, "by_return") == [*both, "make"]
    assert callees(found, "by_await") == [*both, "fetch"]
    assert callees(found, "by_closure") == ["by_closure.inner"]
    assert callees(found, "Store.load") == ["Base.load"]
    assert callees(found, "external") == []
    assert callees(found, "Store.make") == ["Store.__init__"]
    lost = [(item["from"].split("#")[1], item["text"]) for item in found["unresolved"]]
    assert lost == [
        ("unknown", "data.load"),
        ("unknown", "callback"),
        ("loop", "item.load"),
        ("itself", "x.load"),
    ]
    assert len(found["unresolved"][0]["candidates"]) == 3


def test_handlers_and_raises(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write(
        "src/app/flow.py",
        """\
        import errors
        def run():
            try:
                work()
            except (ValueError, errors.Remote) as error:
                raise error
            except OSError:
                raise
            else:
                raise StopIteration
            finally:
                raise make()
        def work():
            raise
        def work():
            raise registry["x"]
        """,
    )
    found = graph(capsys, project.root)
    run = function(found, "run")
    first, second = run["tries"][0]["catches"]
    assert (first["types"], first["rethrows"]) == (["ValueError", "Remote"], [6])
    assert (second["types"], second["rethrows"]) == (["OSError"], [8])
    assert [(item["error"], item["guards"]) for item in run["raises"]] == [
        ("StopIteration", []),
        ("make", []),
    ]
    works = [item for item in found["functions"] if item["name"] == "work"]
    assert [item["id"].split("#")[1] for item in works] == ["work", "work@15"]
    assert [item["raises"][0]["error"] for item in works] == [
        "the current error",
        "registry['x']",
    ]
    assert found["errors"]["StopIteration"] == {"bases": ["Exception"]}


def test_files_it_skips(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/broken.py", "def (:\n")
    project.write("tests/helper.py")
    project.write("src/app/test_x.py")
    project.write("src/app/x_test.py")
    named = project.write("src/app/conftest.py", "raise ValueError\n")
    assert main([str(project.root), "--root", str(project.root), "--json"]) == 0
    out, err = capsys.readouterr()
    assert [item["file"] for item in json.loads(out)["functions"]] == ["src/app/__init__.py"]
    assert "skipped src/app/broken.py:1: " in err
    assert main([str(named), "--root", str(project.root), "--json"]) == 0
    assert "src/app/conftest.py" in capsys.readouterr().out


def test_bad_settings_do_not_stop_it(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    project.write("src/app/a.py", "raise ValueError\n")
    project.configure("bogus = 1")
    found = graph(capsys, project.root)
    assert function(found, "a.py")["problems"][0]["rule"] == "ERV000"


def test_page(project: Project, capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    project.write(
        "src/app/a.py",
        """\
        def run(step):
            step()
        def step():
            raise ValueError("</script><script>alert(1)</script>")
        def other():
            raise KeyError
        """,
    )
    notes = tmp_path / "notes.json"
    link = {
        "from": "src/app/a.py#run",
        "line": 2,
        "to": "src/app/a.py#step",
        "why": "main passes step",
    }
    notes.write_text(
        json.dumps({"title": "T", "errors": {"ValueError": "bad"}, "links": [link]}),
        encoding="utf-8",
    )
    out = tmp_path / "docs" / "tree.html"
    args = [str(project.root), "--root", str(project.root), "--notes", str(notes)]
    args += ["--error", "ValueError", "--out", str(out), "--ide", "pycharm", "--no-animation"]
    assert main([*args, "--link-root", "/Users/me/app"]) == 0
    assert "2 functions, 1 raises, 0 calls" in capsys.readouterr().out
    data = page_data(out)
    assert (data["ide"], data["animation"], data["focus"]) == ("pycharm", False, "ValueError")
    assert data["root"] == "/Users/me/app"
    assert data["notes"]["title"] == "T"
    assert [item["name"] for item in data["functions"]] == ["run", "step"]
    assert data["functions"][0]["calls"][0]["why"] == "main passes step"


def test_notes_can_cut_a_call(
    project: Project, capsys: pytest.CaptureFixture[str], tmp_path: Path
) -> None:
    project.write("src/app/a.py", "def run():\n    raise ValueError\nrun()\n")
    notes = tmp_path / "notes.json"
    cut = {"from": "src/app/a.py#<module>", "line": 3, "to": "src/app/a.py#run", "why": "never"}
    notes.write_text(json.dumps({"cuts": [cut]}), encoding="utf-8")
    assert callees(graph(capsys, project.root), "a.py") == ["run"]
    assert callees(graph(capsys, project.root, "--notes", str(notes)), "a.py") == []


@pytest.mark.parametrize(
    ("notes", "message"),
    [
        ("{", "cannot read"),
        ("[]", "must hold a JSON object"),
        ('{"bogus": 1}', "unknown key 'bogus'"),
        ('{"title": 1}', "title must be text"),
        ('{"functions": []}', "functions must map names to text"),
        ('{"functions": {"x": "y"}}', "no function x"),
        ('{"errors": {"X": "y"}}', "nothing raises X"),
        ('{"links": 1}', "links must be a list"),
        ('{"links": [1]}', "needs exactly from, line, to and why"),
        ('{"links": [{"from": "a", "line": 1, "to": "b", "why": ""}]}', "no function a"),
        (
            f'{{"links": [{NO_SUCH_CALL}]}}',
            "src/app/a.py#run has no such call on line 9",
        ),
        (
            f'{{"cuts": [{NO_SUCH_CALL}]}}',
            "src/app/a.py#run has no such call on line 9",
        ),
    ],
)
def test_notes_that_do_not_fit(
    project: Project, capsys: pytest.CaptureFixture[str], tmp_path: Path, notes: str, message: str
) -> None:
    project.write("src/app/a.py", "def run():\n    raise ValueError\n")
    path = tmp_path / "notes.json"
    path.write_text(notes, encoding="utf-8")
    root = str(project.root)
    assert main([root, "--root", root, "--notes", str(path)]) == 2
    assert message in capsys.readouterr().err


def test_bad_arguments(project: Project, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["does/not/exist"]) == 2
    assert "no such file or folder" in capsys.readouterr().err
    assert main([str(project.root), "--error", "NopeError"]) == 2
    assert "nothing raises NopeError" in capsys.readouterr().err


def test_example_notes_fit(capsys: pytest.CaptureFixture[str]) -> None:
    root = EXAMPLES / "ordering-service"
    graph(capsys, root, "--notes", str(root / "error-tree.notes.json"))
