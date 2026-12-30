using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using ErrorVisibility.Tree;
using Xunit;

namespace ErrorVisibility.Analyzers.Tests;

/// <summary>`erv-tree`, run as a command over the examples and over small projects in a temporary folder.</summary>
public sealed class TreeTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("erv-tree-").FullName;

    public void Dispose() => Directory.Delete(_root, recursive: true);

    [Fact]
    public void Follows_the_ordering_service_down_to_the_payment_client()
    {
        var graph = Graph(Repo.PathTo("examples", "csharp", "ordering-service"));
        Assert.Equal(["OrderRepository.Get", "PaymentClient.ChargeAsync"], Callees(graph, "OrderService.PayAsync"));
        var clause = Function(graph, "OrderService.PayAsync").GetProperty("tries")[0].GetProperty("catches")[0];
        Assert.Equal("""{"line":31,"types":["PaymentFailedException"],"logs":[33],"rethrows":[34],"uses":true,"filter":false}""", Compact(clause));
        var raises = Function(graph, "PaymentClient.ChargeAsync").GetProperty("raises");
        Assert.Equal(["InvalidOperationException [0] ", "PaymentFailedException [] [0,0]"], raises.EnumerateArray().Select(raise =>
            $"{raise.GetProperty("error")} {Compact(raise.GetProperty("guards"))} {(raise.GetProperty("in").ValueKind == JsonValueKind.Null ? "" : Compact(raise.GetProperty("in")))}"));
        Assert.Equal("""{"bases":["AppException"]}""", Compact(graph.GetProperty("errors").GetProperty("PaymentFailedException")));
        Assert.Equal("""{"bases":["SystemException"]}""", Compact(graph.GetProperty("errors").GetProperty("InvalidOperationException")));
        Assert.Equal("next", Assert.Single(graph.GetProperty("unresolved").EnumerateArray()).GetProperty("text").GetString());
    }

    [Fact]
    public void The_example_notes_link_the_middleware_and_cut_the_registration()
    {
        var root = Repo.PathTo("examples", "csharp", "ordering-service");
        var graph = Graph(root, "--notes", Path.Combine(root, "error-tree.notes.json"));
        Assert.Equal(["OrderEndpoints.Map"], Callees(graph, "ErrorHandlerMiddleware.InvokeAsync"));
        Assert.Equal(["AppConfig.Load"], Callees(graph, "Program.cs"));
    }

    [Fact]
    public void Shows_the_problem_of_every_rule()
    {
        var graph = Graph(Repo.PathTo("examples", "csharp", "ordering-service-violations"));
        var rules = graph.GetProperty("functions").EnumerateArray()
            .SelectMany(function => function.GetProperty("problems").EnumerateArray())
            .Select(problem => problem.GetProperty("rule").GetString()![..6]);
        Assert.Equal(7, rules.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void Resolves_calls_by_declared_types()
    {
        Write("Store.cs", """
            namespace App;
            public interface IStore { void Load(); void Load(int count); }
            public abstract class Base { public virtual void Load() => throw new System.TimeoutException(); public void Close() { } }
            public class Store : Base, IStore
            {
                public Store() { }
                public Store(int size) { }
                public override void Load() => base.Load();
                public void Load(int count) { }
                public static Store Make() => new Store();
                public System.Threading.Tasks.Task<Store?> FetchAsync() => null!;
                ~Store() { }
                public static bool operator !(Store store) => true;
            }
            public static class Extensions { public static void Drain(this IStore store, params int[] sizes) { } }
            """);
        Write("Use.cs", """
            namespace App;
            public partial class Service(Store primary)
            {
                private readonly IStore _field = primary;
                public Store? Property { get; set; }
                public int Failing { get { throw new System.Exception(); } }
                public int Arrow => throw new System.Exception();
                public int this[int index] => throw new System.Exception();
                public void ByPrimary() => primary.Load();
                public void ByField() { _field.Load(); }
                public void ByProperty() { this.Property!.Load(3); }
                public void ByInherited() { primary.Close(); }
                public void ByStatic() { Store.Make().Load(); App.Store.Make(); }
                public async System.Threading.Tasks.Task ByAwait() { (await primary.FetchAsync().ConfigureAwait(false)).Load(1); }
                public void ByCast(object value) { ((Store)value).Load(1); }
                public void ByNew() { new Store(4).Load(1); }
                public void ByLocal()
                {
                    var made = Store.Make();
                    made.Load(1);
                    void Inner() { made.Load(1); Deep(); void Deep() { } }
                    Inner();
                }
                public void ByLoop(System.Collections.Generic.List<Store> all, object other)
                {
                    foreach (Store store in all) store.Load(1);
                    if (other is Store found) found.Load(1);
                    if (Try(out Store got)) got.Load(1);
                }
                public void ByExtension(IStore store) { store.Drain(1, 2); }
                public bool Try(out Store store) { store = primary; return true; }
            }
            public partial class Service
            {
                private System.Action<int> _callback = _ => { };
                public void Unknown(System.Func<int> run, System.Collections.Generic.List<Store> all)
                {
                    foreach (var item in all) item.Load();
                    all[0].Load();
                    run();
                    _callback(1);
                    if (Try(out var got)) got.Load();
                    all.ForEach(store => store.Load());
                    var self = self.Next;
                    self.Load();
                    run()();
                }
                public void External(string text) { text.Trim().Load(); System.Console.WriteLine(text); Missing(); }
            }
            """);
        var graph = Graph(_root);
        Assert.Equal(["Store.Load"], Callees(graph, "Service.ByPrimary"));
        Assert.Equal(["Store.Load"], Callees(graph, "Service.ByField"));
        Assert.Equal(["Store.Load"], Callees(graph, "Service.ByProperty"));
        Assert.Equal(["Base.Close"], Callees(graph, "Service.ByInherited"));
        Assert.Equal(["Store.Load", "Store.Make", "Store.Make"], Callees(graph, "Service.ByStatic").Order(StringComparer.Ordinal));
        Assert.Contains("Store.Load", Callees(graph, "Service.ByAwait"));
        Assert.Equal(["Store.Load"], Callees(graph, "Service.ByCast"));
        Assert.Contains("Store.Load", Callees(graph, "Service.ByNew"));
        Assert.Equal(["Service.ByLocal.Inner", "Store.Load", "Store.Make"], Callees(graph, "Service.ByLocal").Order(StringComparer.Ordinal));
        Assert.Equal(["Store.Load", "Service.ByLocal.Inner.Deep"], Callees(graph, "Service.ByLocal.Inner"));
        Assert.Equal(["Store.Load", "Store.Load", "Service.Try", "Store.Load"], Callees(graph, "Service.ByLoop"));
        Assert.Equal(["Extensions.Drain"], Callees(graph, "Service.ByExtension"));
        Assert.Equal(["Base.Load"], Callees(graph, "Store.Load", 0));
        Assert.Equal(["Service.Try"], Callees(graph, "Service.Unknown"));
        Assert.Empty(Callees(graph, "Service.External"));
        var open = graph.GetProperty("unresolved").EnumerateArray().Select(call => call.GetProperty("text").GetString());
        Assert.Equal(["item.Load", "all[0].Load", "run", "_callback", "got.Load", "store.Load", "self.Load", "run"], open);
        foreach (var name in new[] { "Service.Failing", "Service.Arrow", "Service.this[]" })
        {
            Assert.Single(Function(graph, name).GetProperty("raises").EnumerateArray());
        }
    }

    [Fact]
    public void Knows_which_handler_sees_an_exception()
    {
        Write("Flow.cs", """
            using System; using System.Threading.Tasks;
            class Flow
            {
                async Task Work() { throw Make.Failure("x"); }
                async Task Run()
                {
                    try
                    {
                        Work();
                        await Work();
                        Work().Wait();
                        await Task.WhenAll(Work());
                        throw (new System.IO.IOException());
                    }
                    catch (OperationCanceledException) when (Stop()) { }
                    catch (App.Remote error) { throw error; }
                    catch { throw new Exception("y"); }
                    finally { Work(); }
                    try { Work(); } finally { }
                    throw;
                }
                bool Stop() => true;
                bool Stop(int a) => throw _failure;
                bool Stop(string a) { throw new Unlisted(); }
            }
            class Unlisted { }
            """);
        var graph = Graph(_root);
        var run = Function(graph, "Flow.Run");
        var guards = run.GetProperty("calls").EnumerateArray()
            .Where(call => call.GetProperty("text").GetString() == "Work")
            .Select(call => $"{call.GetProperty("line")} {Compact(call.GetProperty("guards"))}");
        Assert.Equal(["9 []", "10 [0]", "11 [0]", "12 [0]", "18 []", "19 []"], guards);
        var clauses = run.GetProperty("tries")[0].GetProperty("catches").EnumerateArray()
            .Select(clause => $"{Compact(clause.GetProperty("types"))} {clause.GetProperty("filter")} {Compact(clause.GetProperty("rethrows"))} {clause.GetProperty("uses")}");
        Assert.Equal(["""["OperationCanceledException"] True [] False""", """["Remote"] False [16] True""", "[] False [] False"], clauses);
        Assert.Equal(["IOException", "Exception", "the current exception"], Errors(run));
        Assert.Equal(["Failure"], Errors(Function(graph, "Flow.Work")));
        Assert.Equal(["_failure"], graph.GetProperty("functions").EnumerateArray().Where(item => item.GetProperty("id").GetString()!.EndsWith("Stop@23", StringComparison.Ordinal)).SelectMany(Errors));
    }

    [Fact]
    public void Reads_the_projects_globalconfig_and_pragmas()
    {
        Write(".globalconfig", "is_global = true\nerror_visibility.loggers = audit\ndotnet_diagnostic.ERV006.severity = none\n");
        Write("Code.cs", """
            class Code
            {
                void Run()
                {
                    try { } catch (System.Exception ex) { audit.LogError(ex, "x"); }
            #pragma warning disable ERV001
                    try { } catch (System.IO.IOException) { }
            #pragma warning restore ERV001
                    try { } catch (System.IO.IOException) { }
            #pragma warning disable
                    try { } catch (System.IO.IOException) { }
            #pragma warning restore
                    throw new System.Exception("x");
                }
            }
            """);
        var run = Function(Graph(_root), "Code.Run");
        Assert.Equal("[5]", Compact(run.GetProperty("tries")[0].GetProperty("catches")[0].GetProperty("logs")));
        var problems = run.GetProperty("problems").EnumerateArray().Select(problem => $"{problem.GetProperty("rule")} {problem.GetProperty("line")}").ToList();
        Assert.Contains("ERV001 no-empty-catch 9", problems);
        Assert.DoesNotContain("ERV001 no-empty-catch 7", problems);
        Assert.DoesNotContain("ERV001 no-empty-catch 11", problems);
        Assert.DoesNotContain(problems, problem => problem.StartsWith("ERV006", StringComparison.Ordinal));

        Write(".globalconfig", "is_global = true\nerror_visibility.bogus = 1\n");
        var (code, _, errors) = Run(_root, "--root", _root, "--json");
        Assert.Equal(0, code);
        Assert.Contains("using the default settings", errors, StringComparison.Ordinal);
    }

    [Fact]
    public void Skips_tests_build_output_and_broken_files()
    {
        Write("A.cs", "class A { void Run() { } }");
        Write("ATests.cs", "class ATests { void Run() { } }");
        Write("obj/B.cs", "class B { void Run() { } }");
        Write("App.Tests/C.cs", "class C { void Run() { } }");
        Write("Broken.cs", "class {");
        var (_, output, errors) = Run(_root, "--root", _root, "--json");
        Assert.Equal(["A.Run"], JsonDocument.Parse(output).RootElement.GetProperty("functions").EnumerateArray().Select(item => item.GetProperty("name").GetString()));
        Assert.Contains("skipped Broken.cs:1:", errors, StringComparison.Ordinal);
        Assert.Contains("ATests.Run", Run(Path.Combine(_root, "ATests.cs"), "--root", _root, "--json").Output, StringComparison.Ordinal);
    }

    [Fact]
    public void Writes_a_page_with_one_error_and_the_notes()
    {
        Write("A.cs", """
            class A
            {
                void Run(System.Action step) { step(); }
                void Step() { throw new System.TimeoutException("</script>"); }
                void Other() { throw new System.IO.IOException(); }
            }
            """);
        Write("notes.json", """
            { "title": "T", "links": [{ "from": "A.cs#A.Run", "line": 3, "to": "A.cs#A.Step", "why": "the caller passes Step" }] }
            """);
        var page = Path.Combine(_root, "docs", "tree.html");
        var (code, output, errors) = Run(_root, "--root", _root, "--notes", Path.Combine(_root, "notes.json"), "--error", "TimeoutException", "--ide", "rider", "--no-animation", "--link-root", "/Users/me/app", "--out", page);
        Assert.True(code == 0, errors);
        Assert.Contains("2 functions, 1 throws, 0 calls", output, StringComparison.Ordinal);
        var html = File.ReadAllText(page);
        const string Open = "id=\"error-tree-data\">";
        var start = html.IndexOf(Open, StringComparison.Ordinal) + Open.Length;
        var data = JsonDocument.Parse(html[start..html.IndexOf("</script>", start, StringComparison.Ordinal)]).RootElement;
        Assert.Equal("rider /Users/me/app TimeoutException False T", string.Join(' ', data.GetProperty("ide"), data.GetProperty("root"), data.GetProperty("focus"), data.GetProperty("animation"), data.GetProperty("notes").GetProperty("title")));
        Assert.Equal("the caller passes Step", Function(data, "A.Run").GetProperty("calls")[0].GetProperty("why").GetString());
    }

    [Fact]
    public void Follows_a_method_shared_by_interfaces_overrides_and_callers()
    {
        // IRoot is reached twice from Leaf, and Leaf twice from IRoot.
        Write("Shapes.cs", """
            namespace App;
            public interface IRoot { void Save(int id); Leaf Next { get; } }
            public interface ILeft : IRoot { }
            public interface IRight : IRoot { }
            public class Leaf : ILeft, IRight
            {
                private static readonly System.Action _done = () => { };
                public Leaf Next { get => this; }
                public Leaf[] Children { get; } = [];
                public (int, int) Pair;
                public void Save(int id) => throw new Gone { Id = id };
                public void Save(int id, bool now = true) => Save(id);
                public Leaf Self() => this;
                public void Nothing() { }
            }
            public class Gone : System.IO.IOException { public int Id; }
            """);
        Write("Callers.cs", """
            global using Alias = App.Leaf;
            namespace App;
            public class Callers(IRoot root, ILeft left)
            {
                public void Direct() { root.Save(1); }
                public void Chained() { root.Next.Self().Save(1, false); left.Missing().Save(1); left.Unknown.Save(2); }
                public void Named() { global::App.Leaf made = Find(); made.Save(1); made.Nothing().Save(1); }
                public void Indexed(Leaf leaf) { leaf.Children[0].Save(1); leaf.Pair.Save(1); (leaf ?? null).Save(1); leaf.Next.Next.Gone.Save(1); leaf.Absent(); }
                public void Both() { Direct(); Chained(); Both(); }
                public Leaf Find() => null!;
                public void Uninitialized() { Leaf late; var (a, b) = (1, 2); late = Find(); late.Save(1); a.Save(1); }
                public void Typeless() { var run = (leaf, id) => leaf.Save(id); int[] all = []; all.Save(1); }
            }
            """);
        var graph = Graph(_root, "--error", "Gone");
        Assert.Equal(["Leaf.Save"], Callees(graph, "Callers.Direct").Distinct());
        Assert.Equal(["Leaf.Save", "Callers.Direct", "Callers.Chained", "Callers.Both"], Callees(graph, "Callers.Both").Prepend("Leaf.Save"));
        Assert.Contains("Leaf.Save", Callees(graph, "Callers.Chained"));
        Assert.Contains("Leaf.Save", Callees(graph, "Callers.Named"));
        Assert.Contains("Leaf.Save", Callees(graph, "Callers.Uninitialized"));
        Assert.Contains("leaf.Save", Graph(_root).GetProperty("unresolved").EnumerateArray().Select(call => call.GetProperty("text").GetString()));
        Assert.DoesNotContain("Leaf.Nothing", graph.GetProperty("functions").EnumerateArray().Select(item => item.GetProperty("name").GetString()));
        Assert.Equal("""{"bases":["IOException"]}""", Compact(graph.GetProperty("errors").GetProperty("Gone")));
        Assert.Equal("""{"bases":["SystemException"]}""", Compact(graph.GetProperty("errors").GetProperty("IOException")));
    }

    [Fact]
    public void Reads_top_level_statements_and_source_generated_log_methods()
    {
        Write("Program.cs", """
            using System;
            var start = () => Start();
            try { start(); Start(); Missing(); base.ToString(); }
            catch (Exception error) { Log.Failed(logger, error); Failed(error); start.Invoke()(); (Failed)(error); }
            void Start() { Stop(); throw new global::System.InvalidOperationException("a message that is long enough to be cut off, because a card has room for one line and no more than that, whatever the code says"); }
            async ValueTask Stop() { throw errors[0] ?? new Exception(); }
            """);
        Write("Log.cs", """
            static partial class Log
            {
                [Obsolete, LoggerMessage(Level = LogLevel.Error, Message = "failed")]
                public static partial void Failed(ILogger logger, Exception error);
            }
            """);
        var graph = Graph(_root);
        var top = Function(graph, "Program.cs");
        Assert.Equal("[4,4]", Compact(top.GetProperty("tries")[0].GetProperty("catches")[0].GetProperty("logs")));
        Assert.Contains("Start", Callees(graph, "Program.cs"));
        var raise = Assert.Single(Function(graph, "Start").GetProperty("raises").EnumerateArray());
        Assert.Equal("InvalidOperationException", raise.GetProperty("error").GetString());
        Assert.EndsWith("...", raise.GetProperty("text").GetString(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("--nope", "unknown option --nope")]
    [InlineData("--out", "--out needs a value")]
    [InlineData("--ide notepad", "--ide must be one of")]
    [InlineData("missing-folder", "no such file or folder: missing-folder")]
    [InlineData("--error NopeException", "nothing throws NopeException")]
    public void Explains_bad_arguments(string args, string message)
    {
        // Without a path the tool reads the working folder: the test binaries, which hold no C# files.
        var (code, _, errors) = Run(args.Split(' '));
        Assert.Equal(2, code);
        Assert.Contains(message, errors, StringComparison.Ordinal);
    }

    [Fact]
    public void Prints_its_help_and_version()
    {
        Assert.Contains("--link-root", Run("--help").Output, StringComparison.Ordinal);
        Assert.StartsWith("erv-tree ", Run("--version").Output, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("{", "cannot read")]
    [InlineData("[]", "must hold a JSON object")]
    [InlineData("""{"bogus":1}""", "unknown key \"bogus\"")]
    [InlineData("""{"title":1}""", "title must be text")]
    [InlineData("""{"functions":[]}""", "functions must map names to text")]
    [InlineData("""{"functions":{"x":"y"}}""", "no function x")]
    [InlineData("""{"errors":{"X":"y"}}""", "nothing throws X")]
    [InlineData("""{"links":1}""", "links must be a list")]
    [InlineData("""{"links":[1]}""", "needs exactly from, line, to and why")]
    [InlineData("""{"links":[{"from":"A.cs#A.Run","line":"1","to":"b","why":""}]}""", "needs exactly from, line, to and why")]
    [InlineData("""{"links":[{"from":"A.cs#A.Run","line":1,"to":"b","why":""}]}""", "no function b")]
    [InlineData("""{"links":[{"from":"A.cs#A.Run","line":9,"to":"A.cs#A.Run","why":""}]}""", "A.cs#A.Run has no such call on line 9")]
    [InlineData("""{"cuts":[{"from":"A.cs#A.Run","line":9,"to":"A.cs#A.Run","why":""}]}""", "A.cs#A.Run has no such call on line 9")]
    public void Rejects_notes_that_do_not_fit(string notes, string message)
    {
        Write("A.cs", "class A { void Run() { } }");
        Write("notes.json", notes);
        var (code, _, errors) = Run(_root, "--root", _root, "--notes", Path.Combine(_root, "notes.json"));
        Assert.Equal(2, code);
        Assert.Contains(message, errors, StringComparison.Ordinal);
    }

    private static (int Code, string Output, string Errors) Run(params string[] args)
    {
        using var output = new StringWriter();
        using var errors = new StringWriter();
        return (Cli.Run(args, output, errors), output.ToString(), errors.ToString());
    }

    private static JsonElement Graph(string root, params string[] args)
    {
        var (code, output, errors) = Run([root, "--root", root, "--json", .. args]);
        Assert.True(code == 0, errors);
        return JsonDocument.Parse(output).RootElement;
    }

    private static JsonElement Function(JsonElement graph, string name, int index = 0) =>
        graph.GetProperty("functions").EnumerateArray().Where(item => item.GetProperty("name").GetString() == name).ElementAt(index);

    private static IEnumerable<string> Callees(JsonElement graph, string name, int index = 0) =>
        Function(graph, name, index).GetProperty("calls").EnumerateArray()
            .SelectMany(call => call.GetProperty("to").EnumerateArray())
            .Select(id => id.GetString()!.Split('#')[1].Split('@')[0])
            .Where(id => !id.EndsWith(".ctor", StringComparison.Ordinal));

    private static IEnumerable<string> Errors(JsonElement function) =>
        function.GetProperty("raises").EnumerateArray().Select(raise => raise.GetProperty("error").GetString()!);

    private static string Compact(JsonElement element) => JsonSerializer.Serialize(element);

    private void Write(string file, string text)
    {
        var path = Path.Combine(_root, file);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }
}
