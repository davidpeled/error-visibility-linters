using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace ErrorVisibility.Tree;

/// <summary>The notes file cannot be used. The message lists every problem in it.</summary>
internal sealed class NotesException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// What an assistant (or a person) adds to the graph the parser read. `links` connect calls the parser could not
/// follow, and `cuts` remove calls it followed although no exception travels back through them. Everything else is
/// text for the page. A note that names a function or a line that does not exist is an error, so a page never shows
/// a made-up place.
/// </summary>
internal static class NotesFile
{
    private static readonly string[] Keys = ["cuts", "errors", "functions", "links", "summary", "title"];
    private static readonly string[] ChangeKeys = ["from", "line", "to", "why"];

    /// <summary>Adds the links to the call sites and returns the texts for the page.</summary>
    public static Notes Apply(string path, IReadOnlyList<Facts> facts)
    {
        JsonElement raw;
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(path));
            raw = document.RootElement.Clone();
        }
        catch (Exception error) when (error is IOException or JsonException)
        {
            throw new NotesException($"cannot read {path}: {error.Message}", error);
        }

        if (raw.ValueKind != JsonValueKind.Object)
        {
            throw new NotesException($"{path} must hold a JSON object");
        }

        var byId = facts.ToDictionary(item => item.Function.Id, StringComparer.Ordinal);
        var problems = raw.EnumerateObject()
            .Where(property => !Keys.Contains(property.Name))
            .Select(property => $"unknown key \"{property.Name}\", allowed: {string.Join(", ", Keys)}")
            .ToList();
        var notes = new Notes(Text("title"), Text("summary"), Texts("functions"), Texts("errors"), Entries("links"), Entries("cuts"));
        problems.AddRange(notes.Functions.Keys.Where(id => !byId.ContainsKey(id)).Select(id => $"no function {id}"));
        var thrown = facts.SelectMany(item => item.Raises).Select(raise => raise.Error).ToHashSet(StringComparer.Ordinal);
        problems.AddRange(notes.Errors.Keys.Where(name => !thrown.Contains(name)).Select(name => $"nothing throws {name}"));
        problems.AddRange(notes.Links.Select(link => Change(link, byId, Add)).OfType<string>());
        problems.AddRange(notes.Cuts.Select(cut => Change(cut, byId, Remove)).OfType<string>());
        return problems.Count == 0 ? notes : throw new NotesException(string.Join('\n', problems.Select(problem => "- " + problem)));

        string? Text(string key)
        {
            if (!raw.TryGetProperty(key, out var value))
            {
                return null;
            }

            if (value.ValueKind != JsonValueKind.String)
            {
                problems.Add($"{key} must be text");
                return null;
            }

            return value.GetString();
        }

        List<JsonElement> Entries(string key)
        {
            if (!raw.TryGetProperty(key, out var value))
            {
                return [];
            }

            if (value.ValueKind != JsonValueKind.Array)
            {
                problems.Add($"{key} must be a list");
                return [];
            }

            return [.. value.EnumerateArray()];
        }

        Dictionary<string, string> Texts(string key)
        {
            if (!raw.TryGetProperty(key, out var value))
            {
                return [];
            }

            if (value.ValueKind != JsonValueKind.Object || value.EnumerateObject().Any(entry => entry.Value.ValueKind != JsonValueKind.String))
            {
                problems.Add($"{key} must map names to text");
                return [];
            }

            return value.EnumerateObject().ToDictionary(entry => entry.Name, entry => entry.Value.GetString()!, StringComparer.Ordinal);
        }
    }

    private static string? Change(JsonElement entry, Dictionary<string, Facts> byId, Func<List<Site>, string, string, bool> change)
    {
        if (entry.ValueKind != JsonValueKind.Object ||
            !entry.EnumerateObject().Select(property => property.Name).Order(StringComparer.Ordinal).SequenceEqual(ChangeKeys) ||
            entry.GetProperty("line") is not { ValueKind: JsonValueKind.Number } number ||
            !number.TryGetInt32(out var line))
        {
            return $"a link or a cut needs exactly from, line, to and why: {entry.GetRawText()}";
        }

        var (from, to) = (entry.GetProperty("from").ToString(), entry.GetProperty("to").ToString());
        if (new[] { from, to }.FirstOrDefault(id => !byId.ContainsKey(id)) is { } unknown)
        {
            return $"no function {unknown}";
        }

        var sites = byId[from].Sites.Where(site => site.Line == line).ToList();
        return change(sites, to, entry.GetProperty("why").ToString()) ? null : $"{from} has no such call on line {line}";
    }

    private static bool Add(List<Site> sites, string to, string why)
    {
        if (sites.Count == 0)
        {
            return false;
        }

        // Several calls on a line: the one the parser could not follow is the one to link.
        var site = sites.Find(site => site.IsOpen) ?? sites[0];
        site.To.Add(to);
        site.Why = why;
        return true;
    }

    private static bool Remove(List<Site> sites, string to, string why) => sites.Sum(site => site.To.RemoveAll(id => id == to)) > 0;
}
