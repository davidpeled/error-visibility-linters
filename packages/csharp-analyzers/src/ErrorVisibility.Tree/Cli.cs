using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace ErrorVisibility.Tree;

/// <summary>`erv-tree`: writes the error tree page of a project, or its graph as JSON for an assistant.</summary>
internal static class Cli
{
    private const string Marker = "/*TREE_DATA*/";

    private const string Help = """
        Usage: erv-tree [options] [paths...]

        Draw how errors travel through a project: a call tree on one HTML page, where every node opens the file,
        method or line in your editor.

          --error NAME      only the calls that can end in this exception
          --notes FILE      JSON with texts and links
          --json            print the graph instead of the page
          --out FILE        the page to write (default: error-tree.html)
          --ide NAME        editor the links open: vscode, vscode-insiders, cursor, windsurf, zed, idea, webstorm,
                            pycharm, rider
          --root DIR        project folder; file names are relative to it (default: .)
          --link-root DIR   project folder on the reader's machine, if different
          --no-animation    start with the animation switched off
          --version, --help
        """;

    private static readonly string[] Ides = ["vscode", "vscode-insiders", "cursor", "windsurf", "zed", "idea", "webstorm", "pycharm", "rider"];

    private static readonly string[] Valued = ["--error", "--notes", "--out", "--ide", "--root", "--link-root"];

    private static readonly string[] Switches = ["--json", "--no-animation", "--version", "--help"];

    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,

        // Readable text in `--json`; Render escapes `<` itself.
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private static readonly JsonSerializerOptions Indented = new(Json) { WriteIndented = true };

    public static int Run(IReadOnlyList<string> args, TextWriter output, TextWriter errors)
    {
        var options = new Dictionary<string, string>(StringComparer.Ordinal);
        var paths = new List<string>();
        for (var index = 0; index < args.Count; index++)
        {
            var arg = args[index];
            if (Valued.Contains(arg) && index + 1 < args.Count)
            {
                options[arg] = args[++index];
            }
            else if (Switches.Contains(arg))
            {
                options[arg] = "";
            }
            else if (arg.StartsWith('-'))
            {
                return Fail(Valued.Contains(arg) ? $"{arg} needs a value" : $"unknown option {arg}\n\n{Help}");
            }
            else
            {
                paths.Add(arg);
            }
        }

        if (options.ContainsKey("--help"))
        {
            output.WriteLine(Help);
            return 0;
        }

        if (options.ContainsKey("--version"))
        {
            output.WriteLine($"erv-tree {typeof(Cli).Assembly.GetName().Version!.ToString(3)}");
            return 0;
        }

        var ide = options.GetValueOrDefault("--ide", "vscode");
        if (!Ides.Contains(ide))
        {
            return Fail($"--ide must be one of {string.Join(", ", Ides)}");
        }

        if (paths.Count == 0)
        {
            paths.Add(".");
        }

        if (paths.Where(path => !File.Exists(path) && !Directory.Exists(path)).ToList() is { Count: > 0 } missing)
        {
            return Fail($"no such file or folder: {string.Join(", ", missing)}");
        }

        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(options.GetValueOrDefault("--root", ".")));
        var project = Project.Read(paths, root, errors);
        var error = options.GetValueOrDefault("--error");
        if (error is not null && !project.Facts.SelectMany(item => item.Raises).Any(raise => raise.Error == error))
        {
            return Fail($"nothing throws {error}");
        }

        Notes? notes = null;
        if (options.TryGetValue("--notes", out var notesPath))
        {
            try
            {
                notes = NotesFile.Apply(notesPath, project.Facts);
            }
            catch (NotesException problem)
            {
                return Fail($"{notesPath} does not fit the code:\n{problem.Message}");
            }
        }

        var graph = project.ToGraph(Path.GetFileName(root), error);
        if (options.ContainsKey("--json"))
        {
            output.WriteLine(JsonSerializer.Serialize(graph, Indented));
            return 0;
        }

        var target = options.GetValueOrDefault("--out", "error-tree.html");
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(target))!);
        File.WriteAllText(target, Render(graph with
        {
            Root = options.GetValueOrDefault("--link-root") ?? root.Replace('\\', '/'),
            Ide = ide,
            Animation = !options.ContainsKey("--no-animation"),
            Focus = error,
            Notes = notes,
        }));
        output.WriteLine($"{target}: {graph.Functions.Count} functions, {graph.Functions.Sum(item => item.Raises.Count)} throws, {graph.Unresolved.Count} calls the parser could not follow");
        return 0;

        int Fail(string message)
        {
            errors.WriteLine($"erv-tree: {message}");
            return 2;
        }
    }

    private static string Render(Graph graph)
    {
        using var stream = typeof(Cli).Assembly.GetManifestResourceStream("error-tree.html")!;
        using var reader = new StreamReader(stream);

        // `<` never appears raw, so no text in the graph can close the script element.
        var data = JsonSerializer.Serialize(graph, Json).Replace("<", "\\u003c", StringComparison.Ordinal);
        return reader.ReadToEnd().Replace(Marker, data, StringComparison.Ordinal);
    }
}
