using System;
using System.Collections.Generic;
using Microsoft.CodeAnalysis;

namespace ErrorVisibility.Analyzers;

/// <summary>A rule's options: its defaults (comma-separated lists) overridden by `error_visibility.rules.&lt;rule&gt;.&lt;option&gt;`.</summary>
internal sealed class RuleOptions
{
    private readonly Dictionary<string, IReadOnlyList<string>> _lists = new(StringComparer.Ordinal);

    public IReadOnlyList<string> List(string name) => _lists[name];

    /// <exception cref="ConfigException">An option is unknown.</exception>
    public static RuleOptions Resolve(Rule rule, IReadOnlyDictionary<string, string> given)
    {
        var options = new RuleOptions();
        foreach (var pair in rule.Options)
        {
            options._lists[pair.Key] = Settings.ParseList(pair.Value);
        }

        foreach (var pair in given)
        {
            if (!rule.Options.ContainsKey(pair.Key))
            {
                var allowed = rule.Options.Count == 0 ? "none" : string.Join(", ", rule.Options.Keys);
                throw new ConfigException($"{Settings.Prefix}rules.{rule.Name}.{pair.Key} is not an option of {rule.Name}. Options: {allowed}.");
            }

            options._lists[pair.Key] = Settings.ParseList(pair.Value);
        }

        return options;
    }
}

/// <summary>One rule: its code, name, message and check.</summary>
internal abstract class Rule
{
    public const string Category = "ErrorVisibility";
    private const string DocsUrl = "https://github.com/davidpeled/error-visibility-linters/blob/main/docs/csharp-analyzers/rules/";

    /// <summary>
    /// The severity is Warning for the rules the ESLint plugin recommends as errors, and Info for those it
    /// recommends as warnings.
    /// </summary>
    protected Rule(string code, string name, string title, string description, DiagnosticSeverity severity)
    {
        Code = code;
        Name = name;
        Descriptor = new DiagnosticDescriptor(
            code,
            title,
            "{0}",
            Category,
            severity,
            isEnabledByDefault: true,
            description: description,
            helpLinkUri: DocsUrl + name + ".md");
    }

    public string Code { get; }

    /// <summary>The kebab-case name shared with the ESLint and Python plugins.</summary>
    public string Name { get; }

    public DiagnosticDescriptor Descriptor { get; }

    /// <summary>Option names and their defaults, as comma-separated lists.</summary>
    public virtual IReadOnlyDictionary<string, string> Options { get; } = new Dictionary<string, string>();

    public abstract void Check(FileContext context, RuleOptions options);
}
