using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ErrorVisibility.Tree;

/// <summary>
/// The error graph, as the page reads it. The format is documented in `tools/error-tree/README.md`; every
/// language's `erv-tree` writes the same.
/// </summary>
internal sealed record Graph(
    int Version,
    string Language,
    string Name,
    IReadOnlyList<GraphFunction> Functions,
    IReadOnlyDictionary<string, GraphError> Errors,
    IReadOnlyList<GraphOpenCall> Unresolved)
{
    // Only in the page, not in `--json`.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Root { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Ide { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? Animation { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Focus { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public Notes? Notes { get; init; }
}

internal sealed record GraphFunction(
    string Id,
    string Name,
    string File,
    int Line,
    int Col,
    int EndLine,
    bool Entry,
    IReadOnlyList<GraphCall> Calls,
    IReadOnlyList<Raise> Raises,
    IReadOnlyList<Try> Tries,
    IReadOnlyList<Problem> Problems);

internal sealed record GraphCall(int Line, int Col, string Text, IReadOnlyList<string> To, IReadOnlyList<int> Guards)
{
    /// <summary>The notes' reason for a call the parser could not follow.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Why { get; init; }
}

internal sealed record GraphOpenCall(string From, int Line, string Text, IReadOnlyList<string> Candidates);

internal sealed record GraphError(IReadOnlyList<string> Bases);

/// <summary>One `throw`. `In` is the (try, clause) whose handler throws it.</summary>
internal sealed record Raise(int Line, int Col, string Error, string Text, IReadOnlyList<int> Guards, IReadOnlyList<int>? In);

internal sealed record Try(int Line, IReadOnlyList<Clause> Catches);

internal sealed record Clause(int Line, IReadOnlyList<string> Types, IReadOnlyList<int> Logs, List<int> Rethrows, bool Uses, bool Filter);

internal sealed record Problem(int Line, string Rule, string Message);

/// <summary>The notes file. Its links and cuts are already applied to the graph; the page only lists the cuts.</summary>
internal sealed record Notes(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Title,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Summary,
    IReadOnlyDictionary<string, string> Functions,
    IReadOnlyDictionary<string, string> Errors,
    IReadOnlyList<JsonElement> Links,
    IReadOnlyList<JsonElement> Cuts);
