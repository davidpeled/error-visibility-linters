using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.CodeAnalysis.Diagnostics;

namespace ErrorVisibility.Analyzers;

/// <summary>An `error_visibility.*` setting holds a value the analyzer cannot use.</summary>
internal sealed class ConfigException(string message) : Exception(message);

/// <summary>Project settings: the defaults overridden by `error_visibility.*` analyzer config keys.</summary>
internal sealed class Settings
{
    public const string Prefix = "error_visibility.";

    /// <summary>Names of logger objects: `_logger.LogError(...)`, `Log.Error(...)`, `this.logger.Warn(...)`.</summary>
    public static readonly IReadOnlyList<string> DefaultLoggers = ["logger", "log"];

    /// <summary>Methods that write a log entry, for Microsoft.Extensions.Logging, Serilog, NLog and log4net.</summary>
    public static readonly IReadOnlyList<string> DefaultLogMethods =
    [
        "LogCritical", "LogError", "LogWarning", "LogInformation", "LogDebug", "LogTrace", "Log",
        "Fatal", "Critical", "Error", "Warning", "Warn", "Information", "Info", "Debug", "Verbose", "Trace",
    ];

    private Settings(IReadOnlyList<string> loggers, IReadOnlyList<string> logMethods, IReadOnlyDictionary<string, RuleOptions> rules)
    {
        Loggers = new HashSet<string>(loggers.Select(Names.NormalizeLogger), StringComparer.Ordinal);
        LogMethods = new HashSet<string>(logMethods, StringComparer.Ordinal);
        Rules = rules;
    }

    /// <summary>Normalized logger names.</summary>
    public HashSet<string> Loggers { get; }

    public HashSet<string> LogMethods { get; }

    public IReadOnlyDictionary<string, RuleOptions> Rules { get; }

    public RuleOptions OptionsFor(Rule rule) => Rules[rule.Name];

    /// <summary>Resolves the `error_visibility.*` keys (possibly none) against the defaults.</summary>
    /// <exception cref="ConfigException">A key is unknown or a value cannot be used.</exception>
    public static Settings Load(AnalyzerConfigOptions options, IReadOnlyList<Rule> rules)
    {
        var raw = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var key in options.Keys)
        {
            var lower = key.ToLowerInvariant();
            if (lower.StartsWith(Prefix, StringComparison.Ordinal) && options.TryGetValue(key, out var value))
            {
                raw[lower.Substring(Prefix.Length)] = value.Trim();
            }
        }

        return Build(raw, rules);
    }

    /// <summary>Resolves settings from keys without the `error_visibility.` prefix.</summary>
    public static Settings Build(IReadOnlyDictionary<string, string> raw, IReadOnlyList<Rule> rules)
    {
        var ruleOverrides = new Dictionary<string, Dictionary<string, string>>(StringComparer.Ordinal);
        foreach (var pair in raw.OrderBy(pair => pair.Key, StringComparer.Ordinal))
        {
            var key = pair.Key;
            if (key is "loggers" or "log_methods")
            {
                continue;
            }

            if (key.StartsWith("rules.", StringComparison.Ordinal))
            {
                var tail = key.Substring("rules.".Length);
                var dot = tail.IndexOf('.');
                if (dot <= 0 || dot == tail.Length - 1)
                {
                    throw new ConfigException($"{Prefix}{key} needs a rule and an option, as in {Prefix}rules.<rule>.<option>.");
                }

                var name = tail.Substring(0, dot);
                if (!ruleOverrides.TryGetValue(name, out var group))
                {
                    ruleOverrides[name] = group = new Dictionary<string, string>(StringComparer.Ordinal);
                }

                group[tail.Substring(dot + 1)] = pair.Value;
                continue;
            }

            throw new ConfigException($"{Prefix}{key} is not a known setting. Known: {Prefix}loggers, {Prefix}log_methods, {Prefix}rules.<rule>.<option>.");
        }

        var ruleOptions = new Dictionary<string, RuleOptions>(StringComparer.Ordinal);
        foreach (var rule in rules)
        {
            var given = ruleOverrides.TryGetValue(rule.Name, out var found) ? found : new Dictionary<string, string>(StringComparer.Ordinal);
            ruleOptions[rule.Name] = RuleOptions.Resolve(rule, given);
            ruleOverrides.Remove(rule.Name);
        }

        if (ruleOverrides.Count > 0)
        {
            var unknown = ruleOverrides.Keys.First();
            throw new ConfigException($"{Prefix}rules.{unknown} is not a rule. Rules: {string.Join(", ", rules.Select(rule => rule.Name))}.");
        }

        var loggers = raw.TryGetValue("loggers", out var loggersSetting) ? ParseList(loggersSetting) : DefaultLoggers;
        var logMethods = raw.TryGetValue("log_methods", out var methodsSetting) ? ParseList(methodsSetting) : DefaultLogMethods;
        return new Settings(loggers, logMethods, ruleOptions);
    }

    public static IReadOnlyList<string> ParseList(string value) =>
        value.Split(',').Select(item => item.Trim()).Where(item => item.Length > 0).ToArray();
}
